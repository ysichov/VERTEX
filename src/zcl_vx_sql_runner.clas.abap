CLASS zcl_vx_sql_runner DEFINITION PUBLIC FINAL CREATE PRIVATE.
  PUBLIC SECTION.
    CLASS-METHODS execute
      IMPORTING sql TYPE string
      RETURNING VALUE(json) TYPE string
      RAISING cx_adt_res_bad_request.
ENDCLASS.

CLASS zcl_vx_sql_runner IMPLEMENTATION.
  METHOD execute.
    DATA(query) = sql.
    REPLACE ALL OCCURRENCES OF cl_abap_char_utilities=>cr_lf IN query WITH space.
    REPLACE ALL OCCURRENCES OF cl_abap_char_utilities=>newline IN query WITH space.
    REPLACE ALL OCCURRENCES OF cl_abap_char_utilities=>horizontal_tab IN query WITH space.
    IF strlen( query ) > 10000.
      RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'SQL exceeds 10000 characters'.
    ENDIF.

    " Exclude statement terminators, comments and host variables outside literals.
    FIND REGEX `^([A-Za-z0-9_ ~+*(),=<>-]|'([^'[:cntrl:]]|'')*')+$` IN query ##REGEX_POSIX.
    IF sy-subrc <> 0.
      RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'SQL contains unsupported characters'.
    ENDIF.
    DATA(words) = to_upper( query ).
    REPLACE ALL OCCURRENCES OF REGEX `'([^']|'')*'` IN words WITH ` # ` ##REGEX_POSIX.
    CONDENSE words.
    FIND REGEX `^WITH ` IN words ##REGEX_POSIX.
    IF sy-subrc <> 0.
      RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'Expected a WITH query'.
    ENDIF.
    FIND REGEX `(^|[^A-Z0-9_])(INTO|APPENDING|PACKAGE|UPDATE|CLIENT|CLIENTS|CLIENTS_SPECIFIED|CONNECTION|PRIVILEGED|BYPASSING|ROWS)([^A-Z0-9_]|$)`
      IN words ##REGEX_POSIX.
    IF sy-subrc = 0.
      RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'Query contains an unsupported SQL clause'.
    ENDIF.

    " Check every data source, including nested SELECTs. The compiler resolves
    " CTE names. Parenthesized and dynamic sources are outside this pilot.
    REPLACE ALL OCCURRENCES OF REGEX `([(),=<>*~-])` IN words WITH ` $1 ` ##REGEX_POSIX.
    CONDENSE words.
    SPLIT words AT space INTO TABLE DATA(tokens).
    DATA(expect_source) = abap_false.
    LOOP AT tokens INTO DATA(token).
      IF expect_source = abap_true.
        FIND REGEX `^\+[A-Z][A-Z0-9_]*$` IN token ##REGEX_POSIX.
        IF sy-subrc <> 0 AND token <> 'T002'.
          RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'Only T002 and CTE sources are allowed'.
        ENDIF.
      ENDIF.
      expect_source = xsdbool( token = 'FROM' OR token = 'JOIN' ).
    ENDLOOP.

    AUTHORITY-CHECK OBJECT 'S_TABU_NAM'
      ID 'TABLE' FIELD 'T002'
      ID 'ACTVT' FIELD '03'.
    IF sy-subrc <> 0.
      RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'Display authorization for T002 is required'.
    ENDIF.

    " Keep complete literals on a single ABAP source line.
    DATA source TYPE string_table.
    APPEND `PROGRAM subpool.` TO source.
    APPEND `FORM run CHANGING result TYPE string.` TO source.
    FIND ALL OCCURRENCES OF REGEX `('([^']|'')*'|[^ '])+` IN query RESULTS DATA(parts) ##REGEX_POSIX.
    DATA line TYPE string.
    LOOP AT parts INTO DATA(part).
      DATA(fragment) = substring( val = query off = part-offset len = part-length ).
      IF part-length > 240.
        RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'SQL segment exceeds 240 characters'.
      ENDIF.
      IF strlen( line ) + part-length >= 240.
        APPEND line TO source.
        CLEAR line.
      ENDIF.
      line = COND #( WHEN line IS INITIAL THEN fragment ELSE line && ` ` && fragment ).
    ENDLOOP.
    APPEND line TO source.
    APPEND `INTO TABLE @DATA(result_rows) UP TO 100 ROWS.` TO source.
    APPEND `DATA table_type TYPE REF TO cl_abap_tabledescr.` TO source.
    APPEND `DATA row_type TYPE REF TO cl_abap_structdescr.` TO source.
    APPEND `table_type ?= cl_abap_typedescr=>describe_by_data( result_rows ).` TO source.
    APPEND `row_type ?= table_type->get_table_line_type( ).` TO source.
    APPEND `DATA columns TYPE string_table.` TO source.
    APPEND `LOOP AT row_type->components INTO DATA(component).` TO source.
    APPEND `  APPEND CONV string( component-name ) TO columns.` TO source.
    APPEND `ENDLOOP.` TO source.
    APPEND `DATA(writer) = cl_sxml_string_writer=>create( type = if_sxml=>co_xt_json ).` TO source.
    APPEND `CALL TRANSFORMATION id SOURCE columns = columns rows = result_rows RESULT XML writer.` TO source.
    APPEND `result = cl_abap_codepage=>convert_from( writer->get_output( ) ).` TO source.
    APPEND `ENDFORM.` TO source.

    DATA program_name TYPE progname.
    DATA compile_error TYPE string.
    DATA compile_line TYPE i.
    GENERATE SUBROUTINE POOL source NAME program_name MESSAGE compile_error LINE compile_line.
    IF sy-subrc <> 0.
      RAISE EXCEPTION TYPE cx_adt_res_bad_request
        EXPORTING explanation = |Generated line { compile_line }: { compile_error }|.
    ENDIF.
    TRY.
        PERFORM run IN PROGRAM (program_name) CHANGING json.
      CATCH cx_root INTO DATA(error).
        RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = error->get_text( ).
    ENDTRY.
  ENDMETHOD.
ENDCLASS.
