REPORT zvertex_sql_runner LINE-SIZE 255.

" Developer probe for a test system. Access to this report gives the
" caller an ABAP SQL query capability. Keep execution developer-only.
" Enable Fixed Point Arithmetic in the report attributes before activation.
PARAMETERS p_sql TYPE c LENGTH 220 LOWER CASE
  DEFAULT 'WITH +langs AS ( SELECT spras FROM t002 WHERE spras = ''E'' ) SELECT spras FROM +langs'
  OBLIGATORY.

START-OF-SELECTION.
  DATA(query) = CONV string( p_sql ).

  " Accept a single SQL fragment. Quoted literals may contain punctuation
  " and doubled apostrophes. Outside literals, allow only SQL tokens.
  FIND REGEX `^([A-Za-z0-9_ /~+*(),=<>-]|'([^'[:cntrl:]]|'')*')+$` IN query ##REGEX_POSIX.
  IF sy-subrc <> 0.
    MESSAGE 'Unsupported SQL characters or an unterminated literal' TYPE 'E'.
  ENDIF.

  DATA(keywords) = to_upper( query ).
  REPLACE ALL OCCURRENCES OF REGEX `'([^']|'')*'` IN keywords WITH space ##REGEX_POSIX.
  CONDENSE keywords.
  FIND REGEX `^(SELECT|WITH) ` IN keywords ##REGEX_POSIX.
  IF sy-subrc <> 0.
    MESSAGE 'Enter a SELECT or WITH query' TYPE 'E'.
  ENDIF.
  FIND REGEX `(^|[^A-Z0-9_])(INTO|APPENDING|PACKAGE|UPDATE|CLIENT|CLIENTS|CLIENTS_SPECIFIED|CONNECTION|PRIVILEGED|BYPASSING|HINTS|ROWS)([^A-Z0-9_]|$)`
    IN keywords ##REGEX_POSIX.
  IF sy-subrc = 0.
    MESSAGE 'Use the current client and leave result handling to the runner' TYPE 'E'.
  ENDIF.

  " The compiler validates the resulting ABAP SQL and infers the row type.
  " The generated pool lives only in this internal session.
  DATA(source) = VALUE string_table(
    ( `PROGRAM subpool.` )
    ( `FORM run CHANGING output TYPE string.` )
    ( query )
    ( `  INTO TABLE @DATA(result_rows) UP TO 100 ROWS.` )
    ( `  DATA(writer) = cl_sxml_string_writer=>create( type = if_sxml=>co_xt_json ).` )
    ( `  CALL TRANSFORMATION id SOURCE rows = result_rows RESULT XML writer.` )
    ( `  output = cl_abap_codepage=>convert_from( writer->get_output( ) ).` )
    ( `ENDFORM.` ) ).

  DATA program_name TYPE progname.
  DATA compile_error TYPE string.
  DATA compile_line TYPE i.
  GENERATE SUBROUTINE POOL source NAME program_name
    MESSAGE compile_error LINE compile_line.
  IF sy-subrc <> 0.
    MESSAGE |Generated line { compile_line }: { compile_error }| TYPE 'E'.
  ENDIF.

  DATA output TYPE string.
  TRY.
      PERFORM run IN PROGRAM (program_name) CHANGING output.
    CATCH cx_root INTO DATA(error).
      MESSAGE error->get_text( ) TYPE 'E'.
  ENDTRY.
  " Mark chunk boundaries so list output preserves spaces in JSON strings.
  DATA offset TYPE i.
  DATA remaining TYPE i.
  DATA chunk_length TYPE i.
  remaining = strlen( output ).
  WHILE remaining > 0.
    chunk_length = nmin( val1 = remaining val2 = 200 ).
    WRITE / |>{ output+offset(chunk_length) }<|.
    offset = offset + chunk_length.
    remaining = remaining - chunk_length.
  ENDWHILE.
