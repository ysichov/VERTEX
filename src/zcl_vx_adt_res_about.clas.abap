CLASS zcl_vx_adt_res_about DEFINITION
  PUBLIC
  INHERITING FROM cl_adt_rest_resource
  FINAL
  CREATE PUBLIC.

  PUBLIC SECTION.
    " One service of the hub: the route it answers on, the class that answers
    " it, and the tool that class reads through, when it needs one.
    TYPES: BEGIN OF ty_service,
             name     TYPE string,
             template TYPE string,
             handler  TYPE seoclsname,
             backend  TYPE string,
           END OF ty_service,
           tt_service TYPE STANDARD TABLE OF ty_service WITH EMPTY KEY.

    "! Every route of the hub, this one included. ZCL_VX_ADT_RES_APP attaches
    "! exactly these, so what this resource reports and what the router serves
    "! are one list and cannot drift apart.
    CLASS-METHODS services
      RETURNING VALUE(rt_service) TYPE tt_service.

    METHODS get REDEFINITION.

  PRIVATE SECTION.
    " What a window is told about one service. ACTIVE is whether the class that
    " answers it has an active version: a class whose tool is not installed
    " never gets one, and its route then fails however it is asked.
    TYPES: BEGIN OF ty_state,
             name    TYPE string,
             handler TYPE string,
             backend TYPE string,
             active  TYPE abap_bool,
           END OF ty_state,
           tt_state TYPE STANDARD TABLE OF ty_state WITH EMPTY KEY.

    TYPES: BEGIN OF ty_backend,
             name      TYPE string,
             installed TYPE abap_bool,
           END OF ty_backend,
           tt_backend TYPE STANDARD TABLE OF ty_backend WITH EMPTY KEY.

    "! Whether a class has an active version. Read from the program directory
    "! rather than by loading the class: a class whose tool has since gone
    "! would stop this resource with a syntax error instead of being reported.
    CLASS-METHODS is_active
      IMPORTING i_class       TYPE seoclsname
      RETURNING VALUE(rv_yes) TYPE abap_bool.
ENDCLASS.


CLASS zcl_vx_adt_res_about IMPLEMENTATION.

  METHOD services.
    " What is left of VERTEX's ABAP: the windows read everything over ADT, and
    " write only a review into ZAVE_REVIEW - which ADT's data preview cannot - and read the
    " dictionary versions ADT keeps none of.
    rt_service = VALUE #(
      ( name = `store`    template = `/vertex/store/{name}`    handler = 'ZCL_VX_ADT_RES_STORE' )
      " Data elements, domains and tables: ADT keeps no version of them on older releases.
      ( name = `ddic`     template = `/vertex/ddic/{type}`     handler = 'ZCL_VX_ADT_RES_DDIC' )
      ( name = `sql`      template = `/vertex/sql`             handler = 'ZCL_VX_ADT_RES_SQL' )
      ( name = `source-scan` template = `/vertex/source-scan`   handler = 'ZCL_VX_ADT_RES_SRC_SCAN' )
      ( name = `about`    template = `/vertex/about`           handler = 'ZCL_VX_ADT_RES_ABOUT' ) ).
  ENDMETHOD.


  METHOD get.
    DATA: lt_state   TYPE tt_state,
          lt_backend TYPE tt_backend,
          lv_body    TYPE string.

    " A window asks this once when it opens, and leaves out what the system
    " does not have instead of offering a button that can only fail.
    DATA(lt_service) = services( ).
    LOOP AT lt_service INTO DATA(ls_service).
      APPEND VALUE #( name    = ls_service-name
                      handler = CONV string( ls_service-handler )
                      backend = ls_service-backend
                      active  = is_active( ls_service-handler ) ) TO lt_state.
    ENDLOOP.

    " No outside tool is read. The list of backends stays in the answer, empty,
    " because a window older than this reads it.

    " Who is logged on, too: the finder's user field starts from it, and it is
    " the server that knows who that is, not the page.
    lv_body = |\{"user":"{ escape( val    = CONV string( sy-uname )
                                  format = cl_abap_format=>e_json_string ) }",| &&
              |"services":{ /ui2/cl_json=>serialize(
                                data        = lt_state
                                pretty_name = /ui2/cl_json=>pretty_mode-low_case ) },| &&
              |"backends":{ /ui2/cl_json=>serialize(
                                data        = lt_backend
                                pretty_name = /ui2/cl_json=>pretty_mode-low_case ) }\}|.

    response->set_body_data(
      content_handler = NEW cl_adt_rest_plain_text_handler( content_type = if_rest_media_type=>gc_appl_json )
      data            = lv_body ).
  ENDMETHOD.


  METHOD is_active.
    DATA(lv_pool) = cl_oo_classname_service=>get_classpool_name( i_class ).
    SELECT SINGLE @abap_true FROM progdir
      WHERE name  = @lv_pool
        AND state = 'A'
      INTO @rv_yes.
  ENDMETHOD.

ENDCLASS.
