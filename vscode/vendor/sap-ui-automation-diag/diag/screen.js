/**
 * What a DIAG decoder knows about one SAP GUI session (a "mode") after a
 * dialog step: the screen as the application server described it.
 *
 * Positions are in character cells, counted from the top left of the
 * window's screen area (the dynpro area below the toolbars): `row` and `col`
 * are absolute in that area, whatever subscreen, tab page or table the
 * element sits in. A popup has its own area; its `position` says where it
 * lies over the main window.
 */
export {};
