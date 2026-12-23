package org.vertex.abap.ui;

import java.util.prefs.Preferences;

import org.eclipse.jface.preference.PreferencePage;
import org.eclipse.swt.SWT;
import org.eclipse.swt.layout.GridLayout;
import org.eclipse.swt.widgets.Button;
import org.eclipse.swt.widgets.Composite;
import org.eclipse.swt.widgets.Control;
import org.eclipse.ui.IWorkbench;
import org.eclipse.ui.IWorkbenchPreferencePage;

/** VERTEX Smart Debugger - the Eclipse side of VS Code's vertex.debug.view3d. */
public class DebugPreferences extends PreferencePage implements IWorkbenchPreferencePage {
	private static final Preferences STORE = Preferences.userRoot().node("org/vertex/abap/debug");
	private Button three;

	/** Flow > 3D, and Constellations on the graphics card; off, Constellations is drawn in 2D. */
	static boolean view3d() {
		return STORE.getBoolean("view3d", false);
	}

	@Override
	public void init(IWorkbench workbench) {
	}

	@Override
	protected Control createContents(Composite parent) {
		Composite box = new Composite(parent, SWT.NONE);
		box.setLayout(new GridLayout(1, false));
		three = new Button(box, SWT.CHECK);
		three.setText("Show Flow > 3D and draw Constellations on the graphics card (slow on weak machines; applies when the view is opened again)");
		three.setSelection(view3d());
		return box;
	}

	@Override
	public boolean performOk() {
		STORE.putBoolean("view3d", three.getSelection());
		try {
			STORE.flush();
		} catch (java.util.prefs.BackingStoreException e) {
			setErrorMessage("The setting could not be saved: " + e.getMessage());
			return false;
		}
		return true;
	}
}
