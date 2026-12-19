import java.io.File;
import java.lang.reflect.Method;

/* Loaded into a running SAP GUI for Java to play one global script, as Scripts > Scripting > Play does.
   The argument is the path of the script. Nothing else in SAP GUI is touched. */
public class VertexBridgeAgent {
    private static final String HANDLER = "com.sap.platin.base.scripting.javaScript.GuiJavaScriptEventHandler";
    private static final String APPLICATION = "com.sap.platin.base.application.GuiApplication";

    /* Run with SAP GUI's own Java: VertexBridgeAgent <process id> <this jar> <script>. */
    public static void main(String[] args) throws Exception {
        com.sun.tools.attach.VirtualMachine vm = com.sun.tools.attach.VirtualMachine.attach(args[0]);
        try { vm.loadAgent(args[1], args[2]); } finally { vm.detach(); }
    }

    /* A failure is written beside the script, where the launcher reads it: SAP GUI's own output is not visible. */
    public static void agentmain(String script) throws Exception {
        try { play(script); }
        catch (Throwable error) {
            java.io.StringWriter text = new java.io.StringWriter();
            error.printStackTrace(new java.io.PrintWriter(text));
            java.nio.file.Files.writeString(java.nio.file.Paths.get(script + ".error"), text.toString());
            throw error instanceof Exception ? (Exception) error : new Exception(error);
        }
    }

    private static void play(String script) throws Exception {
        ClassLoader loader = loader();
        // The script engine is looked up through this thread's loader, and the handler's thread inherits it.
        Thread.currentThread().setContextClassLoader(loader);
        Class<?> handler = Class.forName(HANDLER, true, loader);
        if (handler.getMethod("getGlobalHandler").invoke(null) == null) {
            Class<?> application = Class.forName(APPLICATION, true, loader);
            Object current = application.getMethod("currentApplication").invoke(null);
            handler.getMethod("createGlobalHandler", application).invoke(null, current);
        }
        Method play = handler.getMethod("processGlobalScript", File.class);
        play.invoke(null, new File(script));
    }

    /* SAP GUI loads its classes through its own loader; one of its threads has it. */
    private static ClassLoader loader() throws ClassNotFoundException {
        for (Thread thread : Thread.getAllStackTraces().keySet()) {
            ClassLoader candidate = thread.getContextClassLoader();
            if (candidate == null) continue;
            try {
                Class.forName(HANDLER, false, candidate);
                return candidate;
            } catch (ClassNotFoundException | LinkageError ignored) { }
        }
        throw new ClassNotFoundException("SAP GUI scripting is not loaded in this process.");
    }
}
