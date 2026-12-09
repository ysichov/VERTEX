CLASS zcl_vx_adt_res_sql DEFINITION PUBLIC
  INHERITING FROM cl_adt_rest_resource FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    METHODS post REDEFINITION.
ENDCLASS.

CLASS zcl_vx_adt_res_sql IMPLEMENTATION.
  METHOD post.
    DATA sql TYPE string.
    request->get_body_data(
      EXPORTING content_handler = NEW cl_adt_rest_plain_text_handler( content_type = 'text/plain' )
      IMPORTING data = sql ).
    response->set_body_data(
      content_handler = NEW cl_adt_rest_plain_text_handler( content_type = if_rest_media_type=>gc_appl_json )
      data = zcl_vx_sql_runner=>execute( sql ) ).
  ENDMETHOD.
ENDCLASS.
