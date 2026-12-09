package org.vertex.abap.ui;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.function.Supplier;

import org.eclipse.core.resources.IProject;
import org.eclipse.core.resources.ResourcesPlugin;
import org.eclipse.core.runtime.IStatus;
import org.eclipse.core.runtime.NullProgressMonitor;
import org.eclipse.jface.viewers.LabelProvider;
import org.eclipse.jface.window.Window;
import org.eclipse.swt.SWT;
import org.eclipse.swt.browser.Browser;
import org.eclipse.swt.browser.BrowserFunction;
import org.eclipse.swt.program.Program;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.ui.dialogs.ElementListSelectionDialog;
import org.eclipse.ui.part.ViewPart;
import org.osgi.framework.FrameworkUtil;

import com.sap.adt.communication.resources.AdtRestResourceFactory;
import com.sap.adt.communication.resources.IRestResource;
import com.sap.adt.communication.resources.IRestResourceFactory;
import com.sap.adt.communication.resources.ResourceNotFoundException;
import com.sap.adt.destinations.ui.logon.AdtLogonServiceUIFactory;
import com.sap.adt.project.IAdtCoreProject;
import com.sap.adt.tools.core.project.AdtProjectServiceFactory;

/**
 * A view that is nothing but a browser and a way back to ABAP: it loads a page
 * from the bundle, answers it over the sdeLoad / sdeTake / sdeReady contract,
 * and reads one ADT resource on the system the instance belongs to.
 * <p>
 * Everything the user operates lives in the page. That split is what lets the
 * same page run under a VS Code host, and it is why this class holds no widget
 * of its own.
 */
public abstract class PageView extends ViewPart {

	/** Not a regex metacharacter, and not legal in ABAP object names. */
	protected static final String SEPARATOR = "~";

	private static final String PLACEHOLDER = "/*INIT*/null/*INIT*/";

	protected Browser browser;

	/** The system this window talks to, once resolved. */
	private IProject project;

	/** Answer waiting to be picked up by sdeTake. */
	private String pending;

	/** Bundle-relative path of the page this view hosts. */
	protected abstract String page();

	/**
	 * The JavaScript literal the page starts from, substituted for its INIT
	 * marker. Built here rather than in the page, because only the view knows
	 * what the instance was opened for.
	 */
	protected abstract String initialLiteral();

	/**
	 * Where sdeTake and the ADT plumbing are already in place, this adds what
	 * the page itself calls - sdeLoad, and whatever else the service needs.
	 */
	protected abstract void addFunctions();

	/** The part of the secondary id holding the project name. */
	protected abstract String projectName();

	/**
	 * The tab name for the object on display. Several windows can stand on one
	 * object, so a service that shares that object with another says which it
	 * is - and it says so first, because Eclipse truncates a tab from the right.
	 */
	protected String title(String object) {
		return object;
	}

	@Override
	public void createPartControl(Composite parent) {
		this.browser = new Browser(parent, SWT.EDGE);
		try {
			installPage();
		} catch (org.eclipse.swt.SWTException e) {
			// Edge (WebView2) can be too slow to answer while Eclipse is still starting up. The window says so
			// instead of Eclipse's bare "Failed to create the part's controls"; any other failure goes on as it was.
			if (e.getMessage() == null || !e.getMessage().contains("Waiting for Edge")) {
				throw e;
			}
			this.browser.dispose();
			org.eclipse.swt.widgets.Label message = new org.eclipse.swt.widgets.Label(parent, SWT.WRAP);
			message.setText("The built-in browser (Edge WebView2) did not answer in time - this happens while Eclipse "
					+ "is still starting up. Close this window and open it again a little later.\n\n" + e.getMessage());
		}
	}

	/** True when the page could not be set up and the window shows only why; a subclass then adds nothing. */
	protected boolean pageFailed() {
		return this.browser == null || this.browser.isDisposed();
	}

	private void installPage() {
		// Called once Java says the answer is ready. Handing over a string that
		// is already in memory is instant, so doing it in a callback is safe.
		new BrowserFunction(this.browser, "sdeTake") {
			@Override
			public Object function(Object[] arguments) {
				String result = pending;
				pending = null;
				return result;
			}
		};

		// Opening a link must not navigate the view away from the page it is
		// on, so it goes to whatever the desktop uses for a browser.
		new BrowserFunction(this.browser, "sdeBrowse") {
			@Override
			public Object function(Object[] arguments) {
				if (arguments.length > 0 && arguments[0] != null) {
					Program.launch(String.valueOf(arguments[0]));
				}
				return null;
			}
		};

		// The page reports what it has loaded, so a window driven from its own
		// input bar does not keep the name of the object it was opened on.
		new BrowserFunction(this.browser, "sdeTitle") {
			@Override
			public Object function(Object[] arguments) {
				if (arguments.length > 0 && arguments[0] != null) {
					String object = String.valueOf(arguments[0]);
					if (!object.isEmpty()) {
						setPartName(title(object));
					}
				}
				return null;
			}
		};

		// What the ABAP half on this system has. Every window asks it when it
		// opens and leaves out what is not there, so it belongs to all of them.
		new BrowserFunction(this.browser, "sdeAbout") {
			@Override
			public Object function(Object[] arguments) {
				queue(() -> read("/sap/bc/adt/vertex/about"));
				return null;
			}
		};

		addFunctions();
		if (this instanceof ChatView) {
			new AssistantBridge(this);
		}

		String opened = part(0);
		if (opened != null) {
			setPartName(title(opened));
		}

		loadPage();
	}

	/** The page from the start, for this view's object; the browser functions stay installed. */
	protected void loadPage() {
		try {
			this.browser.setText(readPage().replace(PLACEHOLDER, initialLiteral()));
		} catch (IOException e) {
			this.browser.setText(errorPage(describe(e)));
		}
	}

	/**
	 * Hands work back to the event loop and returns at once. Nothing slow may
	 * run inside a BrowserFunction: the callback executes in the WebView2
	 * message pump, and blocking it makes Edge time out with "Waiting for Edge
	 * operation to terminate".
	 */
	protected void queue(Supplier<String> work) {
		this.browser.getDisplay().asyncExec(() -> deliver(work));
	}

	/** Does the slow work outside the browser callback, then wakes the page. */
	private void deliver(Supplier<String> work) {
		if (this.browser.isDisposed()) {
			return;
		}
		try {
			this.pending = work.get();
		} catch (Throwable e) {
			// An Error too: one that escaped here was only logged, and the page waited for an answer for ever.
			// A resource that is not there is a setup state, not a failure: the
			// plugin is installed on this machine and the ABAP half has never
			// been put on the system. The page says what to install; it needs
			// to be told which of the two this is.
			this.pending = "ERROR:" + (missingBackend(e) ? "NOBACKEND:" : "") + describe(e);
		}
		wake();
	}

	/**
	 * Reports a failure through the page rather than a dialog, for work that did
	 * not come from a page request and so has no answer to return.
	 */
	protected void fail(String text) {
		this.pending = "ERROR:" + text;
		wake();
	}

	private void wake() {
		if (!this.browser.isDisposed()) {
			// No arguments, so nothing has to be escaped into JavaScript.
			this.browser.execute("sdeReady()");
		}
	}

	/**
	 * Reads one ADT resource over the session of this instance's project. Runs
	 * on the UI thread, which is also what ensureLoggedOn needs - fine while the
	 * request is a reaction to a click; real volumes belong in a Job.
	 *
	 * @param path relative to the system root; the destination supplies host and
	 *             port
	 */
	protected String read(String path) {
		return get(resource(path), path);
	}

	/**
	 * The media type to ask for, for a view that reads standard ADT resources: some
	 * of them refuse a request without an Accept header. Null sends none.
	 */
	protected String accept(String path) {
		return null;
	}

	private String get(IRestResource resource, String path) {
		String type = accept(path);
		if (type == null) {
			return resource.get(new NullProgressMonitor(), String.class);
		}
		com.sap.adt.communication.message.IHeaders headers = com.sap.adt.communication.message.HeadersFactory.newHeaders();
		headers.addField(com.sap.adt.communication.message.HeadersFactory.newField("Accept", type));
		return resource.get(new NullProgressMonitor(), headers, String.class);
	}

	/**
	 * Runs WORK on the UI thread and returns its value - or throws its failure - in the calling thread. A failure left
	 * inside syncExec does not reach the caller when Eclipse runs it as pending UI work: it is only logged, the caller
	 * goes on with nothing, and the page waits for ever. An Error comes back as an exception named after it.
	 */
	<T> T onUi(org.eclipse.swt.widgets.Display display, Supplier<T> work) {
		final java.util.concurrent.atomic.AtomicReference<T> value = new java.util.concurrent.atomic.AtomicReference<>();
		final Throwable[] failure = new Throwable[1];
		display.syncExec(() -> {
			try { value.set(work.get()); } catch (Throwable t) { failure[0] = t; }
		});
		if (failure[0] instanceof RuntimeException) throw (RuntimeException) failure[0];
		if (failure[0] != null) throw new IllegalStateException(failure[0].getClass().getSimpleName(), failure[0]);
		return value.get();
	}

	/** Logon and project selection stay on SWT; network I/O runs in the worker. */
	String assistantRead(String path, org.eclipse.swt.widgets.Display display) {
		IRestResource target = onUi(display, () -> {
			if (browser.isDisposed()) throw new IllegalStateException("The VERTEX window was closed.");
			return resource(path);
		});
		return get(target, path);
	}

    /** Read-only ADT repository enumeration uses POST in the ADT protocol. */
    String assistantPost(String path, org.eclipse.swt.widgets.Display display) {
        final IRestResource[] target={onUi(display,()->resource(path))};
        // The package tree (nodestructure) refuses a request without an Accept header ("Accept header missing");
        // this is the type ADT's Project Explorer asks for.
        com.sap.adt.communication.message.IHeaders headers = com.sap.adt.communication.message.HeadersFactory.newHeaders();
        headers.addField(com.sap.adt.communication.message.HeadersFactory.newField("Accept",
                "application/vnd.sap.as+xml;charset=UTF-8;dataname=com.sap.adt.RepositoryObjectTreeContent"));
        return target[0].post(new NullProgressMonitor(), headers, String.class, "");
    }

    /**
     * ADT's data preview on one SELECT, as Eclipse's SQL console runs it: read only, at most rows lines. SelecTor's
     * table, join and pivot are built in the page and read this way. The answer is the data preview's XML.
     */
    String dataPreview(int rows, String sql, org.eclipse.swt.widgets.Display display) {
        final IRestResource[] target = {onUi(display, () -> resource("/sap/bc/adt/datapreview/freestyle?rowNumber=" + rows))};
        com.sap.adt.communication.message.IHeaders headers = com.sap.adt.communication.message.HeadersFactory.newHeaders();
        headers.addField(com.sap.adt.communication.message.HeadersFactory.newField("Content-Type", "text/plain"));
        headers.addField(com.sap.adt.communication.message.HeadersFactory.newField("Accept", "application/*"));
        return target[0].post(new NullProgressMonitor(), headers, String.class, sql);
    }

    /** The logon language of the project's ADT session, as its destination names it. */
    String logonLanguage(org.eclipse.swt.widgets.Display display) {
        return onUi(display, () -> {
            IAdtCoreProject adtProject = abapProject().getAdapter(IAdtCoreProject.class);
            if (adtProject == null) throw new IllegalStateException("The project does not adapt to IAdtCoreProject.");
            return adtProject.getDestinationData().getLanguage();
        });
    }

    /** The user of the project's ADT session - who a review's verdicts are written as. */
    String logonUser(org.eclipse.swt.widgets.Display display) {
        return onUi(display, () -> {
            IAdtCoreProject adtProject = abapProject().getAdapter(IAdtCoreProject.class);
            if (adtProject == null) throw new IllegalStateException("The project does not adapt to IAdtCoreProject.");
            return adtProject.getDestinationData().getUser();
        });
    }

    /** This system's folder of review files: the setting's folder and the project's name under it. */
    java.nio.file.Path reviewDir(org.eclipse.swt.widgets.Display display) {
        String name = onUi(display, () -> abapProject().getName());
        return ReviewPreferences.folder().resolve(name.replaceAll("[^\\w.-]+", "_"));
    }

    /** One review's file: REQUEST or REQUEST__REMOTE, and nothing that could leave the folder. */
    java.nio.file.Path reviewFile(String name, org.eclipse.swt.widgets.Display display) {
        if (!name.matches("[A-Z0-9_/$]{1,20}(__[A-Z0-9]{1,8})?")) throw new IllegalArgumentException("Invalid review name.");
        return reviewDir(display).resolve(name.replace('/', '_') + ".json");
    }

    protected void addAnalysisFunctions() {
        // Writes of a review: KIND "file" writes the review file NAME; "store" posts the review to VERTEX's store
        // resource at TARGET. The answer comes back under ID, as a read's does.
        new BrowserFunction(browser, "sdeAnalysisWrite") {
            @Override public Object function(Object[] args) {
                final String kind = String.valueOf(args[0]), target = String.valueOf(args[1]), body = String.valueOf(args[2]);
                final int id = ((Number) args[3]).intValue();
                org.eclipse.core.runtime.jobs.Job job = new org.eclipse.core.runtime.jobs.Job("VERTEX review save") {
                    @Override protected org.eclipse.core.runtime.IStatus run(org.eclipse.core.runtime.IProgressMonitor monitor) {
                        String result; boolean error = false;
                        try {
                            if (kind.equals("file")) {
                                java.nio.file.Path file = reviewFile(target, browser.getDisplay());
                                java.nio.file.Files.createDirectories(file.getParent());
                                java.nio.file.Files.writeString(file, body, StandardCharsets.UTF_8);
                                result = file.toString();
                            } else if (kind.equals("store")) {
                                if (!target.startsWith("/sap/bc/adt/vertex/store/") || target.contains("..") || target.contains("#")) throw new IllegalArgumentException("Invalid store path.");
                                final IRestResource[] resource = {onUi(browser.getDisplay(), () -> resource(target))};
                                result = resource[0].post(new NullProgressMonitor(), String.class, body);
                            } else if (kind.equals("cte")) {
                                if (!target.equals("/sap/bc/adt/vertex/sql")) throw new IllegalArgumentException("Invalid SQL pilot path.");
                                IRestResource sqlResource = onUi(browser.getDisplay(), () -> resource(target));
                                com.sap.adt.communication.message.IHeaders headers = com.sap.adt.communication.message.HeadersFactory.newHeaders();
                                headers.addField(com.sap.adt.communication.message.HeadersFactory.newField("Content-Type", "text/plain"));
                                headers.addField(com.sap.adt.communication.message.HeadersFactory.newField("Accept", "application/json"));
                                result = sqlResource.post(new NullProgressMonitor(), headers, String.class, body);
                            } else if (kind.equals("adtpost")) {
                                // SAP's where-used is asked by POST, but it reads only: the references and their snippets.
                                if (!target.matches("/sap/bc/adt/repository/informationsystem/(usageReferences(\\?uri=[^#]*)?|usageSnippets)")) throw new IllegalArgumentException("Invalid where-used path.");
                                final IRestResource[] resource = {onUi(browser.getDisplay(), () -> resource(target))};
                                com.sap.adt.communication.message.IHeaders headers = com.sap.adt.communication.message.HeadersFactory.newHeaders();
                                headers.addField(com.sap.adt.communication.message.HeadersFactory.newField("Content-Type", "application/*"));
                                headers.addField(com.sap.adt.communication.message.HeadersFactory.newField("Accept", "application/*"));
                                result = resource[0].post(new NullProgressMonitor(), headers, String.class, body);
                            } else {
                                throw new IllegalArgumentException("Unknown write " + kind + ".");
                            }
                        } catch (Throwable e) { result = describe(e); error = true; }
                        if (result == null) { result = "Eclipse answered nothing for " + kind + " " + target + "."; error = true; }
                        final String answer = result; final boolean failed = error;
                        browser.getDisplay().asyncExec(() -> { if (!browser.isDisposed()) browser.execute("window.vertexAdtReply(" + id + "," + AssistantBridge.quote(answer) + "," + failed + ");"); });
                        return org.eclipse.core.runtime.Status.OK_STATUS;
                    }
                };
                job.schedule();
                return null;
            }
        };
        // The diff of two versions by Eclipse's own Text Compare (LineDiff): old text and its line count, new text
        // and its line count, "X" to ignore case and indentation, and the id the answer is returned under.
        new BrowserFunction(browser, "sdeAnalysisDiff") {
            @Override public Object function(Object[] args) {
                final String[] oldLines = LineDiff.lines(String.valueOf(args[0]), ((Number) args[1]).intValue());
                final String[] newLines = LineDiff.lines(String.valueOf(args[2]), ((Number) args[3]).intValue());
                final boolean ignore = "X".equals(String.valueOf(args[4]));
                final int id = ((Number) args[5]).intValue();
                org.eclipse.core.runtime.jobs.Job job = new org.eclipse.core.runtime.jobs.Job("VERTEX version diff") {
                    @Override protected org.eclipse.core.runtime.IStatus run(org.eclipse.core.runtime.IProgressMonitor monitor) {
                        String result; boolean error = false;
                        try { result = LineDiff.ops(oldLines, newLines, ignore); }
                        catch (Throwable e) { result = describe(e); error = true; }
                        final String answer = result; final boolean failed = error;
                        browser.getDisplay().asyncExec(() -> { if (!browser.isDisposed()) browser.execute("window.vertexAdtReply(" + id + "," + AssistantBridge.quote(answer) + "," + failed + ");"); });
                        return org.eclipse.core.runtime.Status.OK_STATUS;
                    }
                };
                job.schedule();
                return null;
            }
        };
        new BrowserFunction(browser, "sdeAnalysisRead") {
            @Override public Object function(Object[] args) {
                String path=String.valueOf(args[0]); int id=((Number)args[1]).intValue();
                org.eclipse.core.runtime.jobs.Job job=new org.eclipse.core.runtime.jobs.Job("VERTEX ADT source") {
                    @Override protected org.eclipse.core.runtime.IStatus run(org.eclipse.core.runtime.IProgressMonitor monitor) {
                        String result; boolean error=false;
                        try {
                            if(path.startsWith("query:")) {
                                // query:<rows>:<statement> - the statement may hold colons of its own.
                                String[] parts=path.split(":",3);
                                if(parts.length!=3||!parts[1].matches("[0-9]{1,5}")||!parts[2].trim().toUpperCase().startsWith("SELECT "))throw new IllegalArgumentException("Invalid data preview request.");
                                result=dataPreview(Integer.parseInt(parts[1]),parts[2],browser.getDisplay());
                            } else if(path.equals("language:")) {
                                result=logonLanguage(browser.getDisplay());
                            } else if(path.equals("user:")) {
                                result=logonUser(browser.getDisplay());
                            } else if(path.equals("reviewio:")) {
                                // Where reviews are kept: the setting and this system's folder of review files.
                                result="{\"wanted\":"+AssistantBridge.quote(ReviewPreferences.storage())+",\"dir\":"+AssistantBridge.quote(reviewDir(browser.getDisplay()).toString())+"}";
                            } else if(path.equals("reviewfiles:")) {
                                java.nio.file.Path dir = reviewDir(browser.getDisplay());
                                if (!java.nio.file.Files.isDirectory(dir)) result = "[]";
                                else try (java.util.stream.Stream<java.nio.file.Path> files = java.nio.file.Files.list(dir)) {
                                    result = files.filter(java.nio.file.Files::isRegularFile)
                                        .map(file -> file.getFileName().toString())
                                        .filter(name -> name.endsWith(".json") && !name.contains("__"))
                                        .map(name -> AssistantBridge.quote(name.substring(0, name.length() - 5)))
                                        .collect(java.util.stream.Collectors.joining(",", "[", "]"));
                                }
                            } else if(path.startsWith("reviewfile:")) {
                                java.nio.file.Path file=reviewFile(path.substring(11), browser.getDisplay());
                                result=java.nio.file.Files.exists(file)?java.nio.file.Files.readString(file, StandardCharsets.UTF_8):"";
                            } else if(path.startsWith("package:")) {
                                String name=path.substring(8);if(!name.matches("[A-Z0-9_/$]{1,40}"))throw new IllegalArgumentException("Invalid package.");
                                result=assistantPost("/sap/bc/adt/repository/nodestructure?parent_type=DEVC%2FK&withShortDescriptions=true&parent_name="+java.net.URLEncoder.encode(name,java.nio.charset.StandardCharsets.UTF_8), browser.getDisplay());
                            } else if(path.startsWith("object:")) {
                                String[] parts=path.split(":",3);
                                if(parts.length!=3||!parts[2].matches("[A-Z0-9_/$]{1,40}"))throw new IllegalArgumentException("Invalid object.");
                                String uri=parts[1].equals("INCL")?"/sap/bc/adt/programs/includes/"+parts[2].toLowerCase():adtObject(parts[2],parts[1])[0];
                                result="{\"uri\":"+AssistantBridge.quote(uri)+",\"xml\":"+AssistantBridge.quote(assistantRead(uri, browser.getDisplay()))+"}";
                            } else {
                                if(!path.startsWith("/sap/bc/adt/")||path.contains("..")||path.contains("#")||path.contains("\\")||path.toLowerCase().matches(".*%(2e|5c).*"))throw new IllegalArgumentException("Invalid ADT source URI.");
                                result=assistantRead(path, browser.getDisplay());
                            }
                        }catch(Throwable e){result=describe(e);error=true;}
                        // A failure of any kind, and no answer at all, reach the page: it waits for this reply.
                        if(result==null){result="Eclipse answered nothing for "+path+".";error=true;}
                        final String answer=result; final boolean failed=error;
                        browser.getDisplay().asyncExec(()->{if(!browser.isDisposed())browser.execute("window.vertexAdtReply("+id+","+AssistantBridge.quote(answer)+","+failed+");");});
                        return org.eclipse.core.runtime.Status.OK_STATUS;
                    }
                }; job.schedule();return null;
            }
        };
    }

	/**
	 * Writes to one ADT resource over the same session as {@link #read}. The ADT
	 * communication layer carries the CSRF token for the destination, so nothing
	 * here has to fetch one.
	 *
	 * @param body the request body, already JSON
	 */
	protected String write(String path, String body) {
		return resource(path).post(new NullProgressMonitor(), String.class, body);
	}

	private IRestResource resource(String path) {
		IProject project = abapProject();
		IAdtCoreProject adtProject = project.getAdapter(IAdtCoreProject.class);
		if (adtProject == null) {
			throw new IllegalStateException(
					"Project " + project.getName() + " does not adapt to IAdtCoreProject.");
		}

		IStatus logon = AdtLogonServiceUIFactory.createLogonServiceUI().ensureLoggedOn(project);
		if (!logon.isOK()) {
			throw new IllegalStateException(
					"Logon to " + project.getName() + " failed: " + logon.getMessage());
		}

		IRestResourceFactory factory = AdtRestResourceFactory.createRestResourceFactory();
		IRestResource resource = factory.createResourceWithStatelessSession(URI.create(path),
				adtProject.getDestinationId());
		addContentHandlers(resource);
		return resource;
	}

	private static final java.util.regex.Pattern REF = java.util.regex.Pattern.compile("<adtcore:objectReference\\b[^>]*>");
	private static final java.util.regex.Pattern ATTR = java.util.regex.Pattern.compile("adtcore:(uri|name|type)=\"([^\"]*)\"");

	/**
	 * The ADT URI and type of an object named the way VERTEX names it (PROG, CLAS, INTF, FUNC), for opening it in
	 * ADT's editor. A function module's URI goes through its group, which the caller does not know: it is searched.
	 * Reading the search needs a view that adds an application/xml content handler.
	 *
	 * @return the URI path and the ADT type
	 */
	protected String[] adtObject(String name, String type) {
		switch (type) {
		case "PROG": return new String[] { "/sap/bc/adt/programs/programs/" + encode(name), "PROG/P" };
		case "INCL": return new String[] { "/sap/bc/adt/programs/includes/" + encode(name), "PROG/I" };
		case "CLAS": return new String[] { "/sap/bc/adt/oo/classes/" + encode(name), "CLAS/OC" };
		case "INTF": return new String[] { "/sap/bc/adt/oo/interfaces/" + encode(name), "INTF/OI" };
		case "FUNC":
			// The type-filtered quick search can leave out a standard function module, which an unfiltered search of
			// the exact name returns as a FUGR reference - as VS Code does. Exact name either way, not a fuzzy match.
			String[] hit = functionModule(name, "&objectType=FUGR/FF", "FUGR/FF");
			if (hit == null) hit = functionModule(name, "", "FUGR/");
			if (hit != null) return hit;
			throw new IllegalStateException("Function module " + name + " was not found.");
		default:
			throw new IllegalStateException("No ADT editor is known for object type " + type + ".");
		}
	}

	/** The ADT URI and type of the one search result named NAME whose type starts with TYPE, or null. */
	private String[] functionModule(String name, String filter, String type) {
		String found = read("/sap/bc/adt/repository/informationsystem/search?operation=quickSearch&maxResults=20" + filter
				+ "&query=" + encode(name));
		java.util.regex.Matcher m = REF.matcher(found);
		while (m.find()) {
			String refUri = null, refName = null, refType = null;
			java.util.regex.Matcher a = ATTR.matcher(m.group());
			while (a.find()) {
				if (a.group(1).equals("uri")) refUri = a.group(2);
				if (a.group(1).equals("name")) refName = a.group(2);
				if (a.group(1).equals("type")) refType = a.group(2);
			}
			if (name.equalsIgnoreCase(refName) && refUri != null && refType != null && refType.startsWith(type))
				return new String[] { refUri, refType };
		}
		return null;
	}

	private static String encode(String value) {
		return java.net.URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
	}

    /** Standard ADT metadata has versioned vendor XML media types. */
    protected void addAdtTextHandlers(IRestResource resource) {
        resource.addContentHandler(new TextContentHandler("text/plain"));
        resource.addContentHandler(new TextContentHandler("application/xml"));
        // ADT's revision feed, read by Versions and the review.
        resource.addContentHandler(new TextContentHandler("application/atom+xml"));
        for (String family : new String[] {"programs.programs", "programs.includes", "oo.classes", "oo.interfaces", "functions.functionmodules", "functions.functiongroups"}) {
            resource.addContentHandler(new TextContentHandler("application/vnd.sap.adt."+family+"+xml"));
            for(int version=1;version<=9;version++)resource.addContentHandler(new TextContentHandler("application/vnd.sap.adt."+family+".v"+version+"+xml"));
        }
        // Register the negotiated XML version before the response is converted.
        resource.addResponseFilter((request,response)->{
            if(response.getBody()==null)return;
            String type=response.getBody().getContentType();
            if(type==null)return;
            String media=type.split(";",2)[0].trim().toLowerCase(java.util.Locale.ROOT);
            if(media.startsWith("application/vnd.sap.")&&media.endsWith("+xml"))resource.addContentHandler(new TextContentHandler(media));
        });
    }

	/** The VERTEX resources answer JSON; a view reading standard ADT resources adds more. */
	protected void addContentHandlers(IRestResource resource) {
		resource.addContentHandler(new TextContentHandler("application/json"));
	}

	/**
	 * The system this window reads from. It travels in the secondary id, because
	 * that is the only per-instance state Eclipse restores after a restart.
	 */
	protected IProject abapProject() {
		if (this.project != null && this.project.isAccessible()) {
			return this.project;
		}
		String name = projectName();
		if (name != null) {
			IProject named = ResourcesPlugin.getWorkspace().getRoot().getProject(name);
			if (named.exists()) {
				this.project = named;
				return this.project;
			}
		}
		this.project = withoutAProject(name);
		return this.project;
	}

	/**
	 * Which system to read from when the secondary id names no project, or names
	 * one this workspace no longer has. Opened from an object there is one to
	 * inherit; opened through Show View, or after the workspace changed, there
	 * is not - one project is then unambiguous, several are not, and the user is
	 * asked rather than guessed at.
	 *
	 * @param name the project the id named, or null when it named none
	 */
	protected IProject withoutAProject(String name) {
		IProject[] projects = AdtProjectServiceFactory.createProjectService()
			.getAvailableAbapProjects();
		if (projects.length == 0) {
			throw new IllegalStateException(
				"No ABAP project in this workspace. Create one, then load again.");
		}
		if (projects.length == 1) {
			return projects[0];
		}
		ElementListSelectionDialog dialog = new ElementListSelectionDialog(
			getSite().getShell(), new LabelProvider() {
				@Override
				public String getText(Object element) {
					return ((IProject) element).getName();
				}
			});
		dialog.setTitle("VERTEX");
		dialog.setMessage("Which ABAP project should this window read from?");
		dialog.setElements(projects);
		if (dialog.open() != Window.OK) {
			throw new IllegalStateException("No system was chosen, so nothing was read.");
		}
		return (IProject) dialog.getFirstResult();
	}

	/** One part of the secondary id, or null when it is not there. */
	protected String part(int index) {
		String secondaryId = getViewSite().getSecondaryId();
		if (secondaryId == null) {
			return null;
		}
		String[] parts = secondaryId.split(SEPARATOR, -1);
		return index < parts.length && !parts[index].isEmpty() ? parts[index] : null;
	}

	private String readPage() throws IOException {
		return readResource(page());
	}

	/**
	 * Reads a file that ships inside the bundle, as text. A page is one such
	 * file; a library a page needs is another, and neither can be fetched over
	 * a URL, because the browser is handed its document as a string and so has
	 * no address to resolve anything against.
	 *
	 * @param path bundle-relative, e.g. resources/mermaid.min.js
	 */
	protected String readResource(String path) throws IOException {
		String text = readEntry(path);
		// What the Tools pages share (resources/vertex-page.js) goes where a page marks it, whichever view reads the
		// page: ToolsView's bundle, ChatView and MetricsView alike. VS Code's tools-window.js and extension.js do the same.
		if (path.endsWith(".html") && text.contains(SHARED_PAGE)) {
			text = text.replace(SHARED_PAGE, readEntry("resources/vertex-page.js"));
		}
		// The waiting scenes (resources/vertex-task-visual.js), shared with VS Code's task-visual.js the same way.
		if (path.endsWith(".html") && text.contains(TASK_VISUAL)) {
			text = text.replace(TASK_VISUAL, readEntry("resources/vertex-task-visual.js"));
		}
		// The VERTEX logo (vscode/images/icon.png, copied into the bundle by eclipse/prepare.js), as VS Code's
		// tools-window.js puts it in.
		if ((path.endsWith(".html") || path.endsWith(".css")) && text.contains(LOGO)) {
			text = text.replace(LOGO, "data:image/png;base64," + java.util.Base64.getEncoder().encodeToString(readBytes("assistant/vertex-logo.png")));
		}
		return text;
	}

	private static final String SHARED_PAGE = "/*VERTEX_PAGE*/";
	private static final String TASK_VISUAL = "/*VERTEX_TASK_VISUAL*/";
	private static final String LOGO = "/*VERTEX_LOGO*/";

	private byte[] readBytes(String path) throws IOException {
		URL entry = FrameworkUtil.getBundle(getClass()).getEntry(path);
		if (entry == null) throw new IOException("The bundle has no " + path + ".");
		try (InputStream in = entry.openStream()) { return in.readAllBytes(); }
	}

	/**
	 * The analysis worker as a page runs it: resources/eclipse-frontend.js with the VS Code analysis
	 * (resources/vertex-frontend.js) put in as the string it starts the worker from.
	 */
	protected String analysisWorker() throws IOException {
		return readEntry("resources/eclipse-frontend.js").replace("/*FRONTEND_BUNDLE*/",
				AssistantBridge.quote(readEntry("resources/vertex-frontend.js")).replace("<", "\\u003c"));
	}

	/** A script carried in a page rather than loaded by it: its text must not close the tag it stands in. */
	protected static String inline(String script) {
		return script.replace("</script", "<\\/script");
	}

	private String readEntry(String path) throws IOException {
		URL entry = FrameworkUtil.getBundle(getClass()).getEntry(path);
		if (entry == null) {
			throw new IOException(path + " is missing from the bundle."
					+ " Check that build.properties lists resources/ under bin.includes.");
		}
		try (InputStream in = entry.openStream()) {
			return new String(in.readAllBytes(), StandardCharsets.UTF_8);
		}
	}

	private static boolean missingBackend(Throwable e) {
		for (Throwable t = e; t != null; t = t.getCause()) {
			if (t instanceof ResourceNotFoundException) {
				return true;
			}
		}
		return false;
	}

	protected static String describe(Throwable e) {
		StringBuilder sb = new StringBuilder();
		for (Throwable t = e; t != null; t = t.getCause()) {
			if (sb.length() > 0) {
				sb.append(" | ");
			}
			sb.append(t.getMessage() == null ? t.getClass().getName() : t.getMessage());
		}
		return sb.toString();
	}

	private static String errorPage(String text) {
		return "<!DOCTYPE html><html><head><meta charset='utf-8'></head><body>"
				+ "<pre style='font:12px Consolas,monospace;color:#a5292a;padding:12px'>"
				+ escape(text) + "</pre></body></html>";
	}

	private static String escape(String text) {
		return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
	}

	@Override
	public void setFocus() {
		DetachedView.reveal(this);
		if (!pageFailed()) {
			this.browser.setFocus();
		}
	}
}
