CLASS zcl_vx_adt_res_src_scan DEFINITION PUBLIC
  INHERITING FROM cl_adt_rest_resource FINAL CREATE PUBLIC.
  PUBLIC SECTION.
    METHODS post REDEFINITION.
  PRIVATE SECTION.
    TYPES: BEGIN OF ty_cursor,
             object TYPE tadir-object,
             name TYPE tadir-obj_name,
             include TYPE progname,
             line TYPE i,
           END OF ty_cursor,
           BEGIN OF ty_request,
             package TYPE string,
             object_mask TYPE string,
             pattern TYPE string,
             regex TYPE abap_bool,
             whole_word TYPE abap_bool,
             subpackages TYPE abap_bool,
             skip_comments TYPE abap_bool,
             max_hits TYPE i,
             cursor TYPE ty_cursor,
             object TYPE tadir-object,
             name TYPE tadir-obj_name,
             include TYPE progname,
             line TYPE i,
           END OF ty_request,
           BEGIN OF ty_hit,
             object TYPE tadir-object,
             name TYPE tadir-obj_name,
             include TYPE progname,
             line TYPE i,
             source TYPE string,
             editor_type TYPE tadir-object,
             editor_include TYPE string,
             method TYPE string,
             offset TYPE i,
             match_offset TYPE i,
             match_length TYPE i,
             occurrences TYPE i,
             context_first_line TYPE i,
             context TYPE string_table,
           END OF ty_hit,
           ty_hits TYPE STANDARD TABLE OF ty_hit WITH EMPTY KEY,
           ty_includes TYPE STANDARD TABLE OF progname WITH EMPTY KEY,
           BEGIN OF ty_result,
             hits TYPE ty_hits,
             next_cursor TYPE ty_cursor,
             first_line TYPE i,
             source TYPE string_table,
           END OF ty_result.
    CONSTANTS hit_limit TYPE i VALUE 200.
    CONSTANTS object_limit TYPE i VALUE 100.
    CONSTANTS include_limit TYPE i VALUE 400.
    CLASS-METHODS search IMPORTING input TYPE ty_request
      RETURNING VALUE(result) TYPE ty_result RAISING cx_adt_res_bad_request.
    CLASS-METHODS source_at_hit IMPORTING input TYPE ty_request
      RETURNING VALUE(result) TYPE ty_result RAISING cx_adt_res_bad_request.
    CLASS-METHODS includes IMPORTING owner TYPE tadir
      RETURNING VALUE(names) TYPE ty_includes.
    CLASS-METHODS can_display IMPORTING owner TYPE tadir RETURNING VALUE(allowed) TYPE abap_bool.
ENDCLASS.

CLASS zcl_vx_adt_res_src_scan IMPLEMENTATION.
  METHOD post.
    DATA body TYPE string.
    DATA input TYPE ty_request.
    request->get_body_data(
      EXPORTING content_handler = NEW cl_adt_rest_plain_text_handler( content_type = if_rest_media_type=>gc_appl_json )
      IMPORTING data = body ).
    IF body IS INITIAL OR strlen( body ) > 4000.
      RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'Invalid source scan request size'.
    ENDIF.
    TRY.
        /ui2/cl_json=>deserialize( EXPORTING json = body CHANGING data = input ).
      CATCH cx_root INTO DATA(parse_error).
        RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = parse_error->get_text( ).
    ENDTRY.

    DATA(result) = COND ty_result( WHEN input-include IS INITIAL THEN search( input ) ELSE source_at_hit( input ) ).
    response->set_body_data(
      content_handler = NEW cl_adt_rest_plain_text_handler( content_type = if_rest_media_type=>gc_appl_json )
      data = /ui2/cl_json=>serialize( data = result pretty_name = /ui2/cl_json=>pretty_mode-low_case ) ).
  ENDMETHOD.

  METHOD search.
    DATA(package_mask) = to_upper( input-package ).
    DATA(object_mask) = to_upper( input-object_mask ).
    FIND REGEX `^[A-Z0-9_/$][A-Z0-9_/$*+]{0,29}$` IN package_mask ##REGEX_POSIX.
    IF sy-subrc <> 0 OR input-pattern IS INITIAL OR strlen( input-pattern ) > 255 OR input-cursor-line < 0.
      RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'Enter a package or a package mask and a search pattern'.
    ENDIF.
    IF object_mask IS NOT INITIAL.
      FIND REGEX `^[A-Z0-9_/$*+]{1,40}$` IN object_mask ##REGEX_POSIX.
      IF sy-subrc <> 0.
        RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'Invalid object mask'.
      ENDIF.
    ENDIF.
    DATA pattern TYPE REF TO cl_abap_regex.
    IF input-regex = abap_true OR input-whole_word = abap_true.
      TRY.
          DATA(expression) = input-pattern.
          IF input-regex = abap_false.
            REPLACE ALL OCCURRENCES OF `\E` IN expression WITH `\E\\E\Q`.
            expression = `(?<!\w)\Q` && expression && `\E(?!\w)`.
          ENDIF.
          pattern = cl_abap_regex=>create_pcre( pattern = expression ignore_case = abap_true ).
        CATCH cx_sy_regex INTO DATA(regex_error).
          RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = regex_error->get_text( ).
      ENDTRY.
    ENDIF.

    DATA package_filter TYPE RANGE OF tdevc-devclass.
    DATA object_filter TYPE RANGE OF tadir-obj_name.
    package_filter = VALUE #( ( sign = 'I' option = 'CP' low = package_mask ) ).
    IF object_mask IS NOT INITIAL.
      object_filter = VALUE #( ( sign = 'I' option = 'CP' low = object_mask ) ).
    ENDIF.
    IF input-subpackages = abap_true.
      SELECT devclass FROM tdevc WHERE devclass IN @package_filter
        ORDER BY devclass INTO TABLE @DATA(packages) UP TO 101 ROWS.
      IF lines( packages ) > 100.
        RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'Package mask matches more than 100 packages'.
      ENDIF.
      CLEAR package_filter.
      LOOP AT packages INTO DATA(package).
        APPEND VALUE #( sign = 'I' option = 'EQ' low = package-devclass ) TO package_filter.
        cl_pak_package_queries=>get_all_subpackages(
          EXPORTING im_package = package-devclass
          IMPORTING et_subpackages = DATA(subpackages)
          EXCEPTIONS OTHERS = 1 ).
        IF sy-subrc <> 0.
          RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'Cannot read subpackages'.
        ENDIF.
        LOOP AT subpackages INTO DATA(subpackage).
          APPEND VALUE #( sign = 'I' option = 'EQ' low = subpackage-package ) TO package_filter.
        ENDLOOP.
      ENDLOOP.
      SORT package_filter BY low.
      DELETE ADJACENT DUPLICATES FROM package_filter COMPARING low.
      IF package_filter IS INITIAL.
        RETURN.
      ENDIF.
      IF lines( package_filter ) > 100.
        RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'Search scope exceeds 100 packages'.
      ENDIF.
    ENDIF.
    DATA(owner_count) = object_limit + 1.
    DATA(page_size) = COND i( WHEN input-max_hits > 0
                              THEN nmin( val1 = input-max_hits val2 = hit_limit ) ELSE hit_limit ).
    SELECT * FROM tadir
      WHERE pgmid = 'R3TR' AND object IN ( 'PROG', 'CLAS', 'INTF', 'FUGR' )
        AND devclass IN @package_filter AND obj_name IN @object_filter AND delflag = @space
        AND ( object > @input-cursor-object
           OR ( object = @input-cursor-object AND obj_name >= @input-cursor-name ) )
      ORDER BY object, obj_name
      INTO TABLE @DATA(owners) UP TO @owner_count ROWS.

    DATA scanned TYPE HASHED TABLE OF progname WITH UNIQUE KEY table_line.
    DATA source TYPE string_table.
    LOOP AT owners INTO DATA(owner).
      IF sy-tabix > object_limit.
        result-next_cursor = VALUE #( object = owner-object name = owner-obj_name ).
        RETURN.
      ENDIF.
      CHECK can_display( owner ) = abap_true.
      DATA(resuming) = xsdbool( owner-object = input-cursor-object AND owner-obj_name = input-cursor-name ).
      DATA(names) = includes( owner ).
      SORT names BY table_line.
      LOOP AT names INTO DATA(include).
        IF resuming = abap_true AND include < input-cursor-include.
          CONTINUE.
        ENDIF.
        INSERT include INTO TABLE scanned.
        CHECK sy-subrc = 0.
        IF lines( scanned ) > include_limit.
          result-next_cursor = VALUE #( object = owner-object name = owner-obj_name include = include ).
          RETURN.
        ENDIF.
        READ REPORT include INTO source STATE 'A'.
        CHECK sy-subrc = 0.
        DATA navigation TYPE ty_hit.
        CLEAR navigation.
        DATA(method_line) = 0.
        IF owner-object = 'PROG' AND include = owner-obj_name.
          DATA subc TYPE trdir-subc.
          CLEAR subc.
          SELECT SINGLE subc FROM trdir WHERE name = @include INTO @subc.
          navigation-editor_type = COND #( WHEN subc = 'I' THEN 'INCL' ELSE 'PROG' ).
        ELSEIF owner-object = 'CLAS'.
          CASE include+30.
            WHEN 'CCDEF'. navigation-editor_include = 'definitions'.
            WHEN 'CCIMP'. navigation-editor_include = 'implementations'.
            WHEN 'CCMAC'. navigation-editor_include = 'macros'.
            WHEN 'CCAU'.  navigation-editor_include = 'testclasses'.
            WHEN OTHERS.
              IF include+30(2) = 'CM'.
                LOOP AT source INTO DATA(method_source).
                  DATA(source_line) = sy-tabix.
                  FIND REGEX `^[[:space:]]*METHOD[[:space:]]+([^[:space:].]+)` IN method_source IGNORING CASE
                    SUBMATCHES navigation-method ##REGEX_POSIX.
                  IF sy-subrc = 0.
                    method_line = source_line.
                    EXIT.
                  ENDIF.
                ENDLOOP.
              ENDIF.
          ENDCASE.
          IF navigation-editor_include IS NOT INITIAL OR navigation-method IS NOT INITIAL.
            navigation-editor_type = 'CLAS'.
          ENDIF.
        ENDIF.

        LOOP AT source INTO DATA(line).
          DATA(line_number) = sy-tabix.
          IF resuming = abap_true AND include = input-cursor-include AND line_number < input-cursor-line.
            CONTINUE.
          ENDIF.
          IF input-skip_comments = abap_true.
            FIND REGEX `^\*|^ *"` IN line ##REGEX_POSIX.
            IF sy-subrc = 0.
              CONTINUE.
            ENDIF.
          ENDIF.
          DATA(matched) = abap_false.
          DATA match_offset TYPE i.
          DATA match_length TYPE i.
          DATA(occurrences) = 0.
          TRY.
              IF pattern IS BOUND.
                DATA(matcher) = pattern->create_matcher( text = line ).
                matched = matcher->find_next( ).
                IF matched = abap_true.
                  match_offset = matcher->get_offset( ).
                  match_length = matcher->get_length( ).
                  occurrences = 1.
                  WHILE matcher->find_next( ) = abap_true.
                    occurrences = occurrences + 1.
                  ENDWHILE.
                ENDIF.
              ELSE.
                FIND ALL OCCURRENCES OF input-pattern IN line IGNORING CASE RESULTS DATA(matches).
                occurrences = lines( matches ).
                matched = xsdbool( occurrences > 0 ).
                IF matched = abap_true.
                  match_offset = matches[ 1 ]-offset.
                  match_length = matches[ 1 ]-length.
                ENDIF.
              ENDIF.
            CATCH cx_sy_regex INTO regex_error.
              RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = regex_error->get_text( ).
          ENDTRY.
          CHECK matched = abap_true.
          IF lines( result-hits ) = page_size.
            result-next_cursor = VALUE #( object = owner-object name = owner-obj_name
                                          include = include line = line_number ).
            RETURN.
          ENDIF.
          DATA(hit) = navigation.
          IF method_line > 0.
            IF line_number < method_line.
              CLEAR: hit-editor_type, hit-method.
            ELSE.
              hit-offset = line_number - method_line.
            ENDIF.
          ENDIF.
          hit-object = owner-object.
          hit-name = owner-obj_name.
          hit-include = include.
          hit-line = line_number.
          hit-source = line.
          hit-match_offset = match_offset.
          hit-match_length = match_length.
          hit-occurrences = occurrences.
          hit-context_first_line = nmax( val1 = 1 val2 = line_number - 2 ).
          DATA(last_context_line) = nmin( val1 = lines( source ) val2 = line_number + 2 ).
          APPEND LINES OF source FROM hit-context_first_line TO last_context_line TO hit-context.
          APPEND hit TO result-hits.
        ENDLOOP.
      ENDLOOP.
    ENDLOOP.
  ENDMETHOD.

  METHOD source_at_hit.
    SELECT SINGLE * FROM tadir
      WHERE pgmid = 'R3TR' AND object = @input-object AND obj_name = @input-name AND delflag = @space
      INTO @DATA(owner).
    IF sy-subrc <> 0 OR can_display( owner ) = abap_false.
      RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'Source is unavailable'.
    ENDIF.
    DATA(names) = includes( owner ).
    IF NOT line_exists( names[ table_line = input-include ] ) OR input-line < 1.
      RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'Invalid source location'.
    ENDIF.
    DATA source TYPE string_table.
    READ REPORT input-include INTO source STATE 'A'.
    IF sy-subrc <> 0 OR input-line > lines( source ).
      RAISE EXCEPTION TYPE cx_adt_res_bad_request EXPORTING explanation = 'Source location is unavailable'.
    ENDIF.
    result-first_line = nmax( val1 = 1 val2 = input-line - 15 ).
    DATA(last_line) = nmin( val1 = lines( source ) val2 = input-line + 15 ).
    APPEND LINES OF source FROM result-first_line TO last_line TO result-source.
  ENDMETHOD.

  METHOD can_display.
    AUTHORITY-CHECK OBJECT 'S_DEVELOP'
      ID 'DEVCLASS' FIELD owner-devclass
      ID 'OBJTYPE' FIELD owner-object
      ID 'OBJNAME' FIELD owner-obj_name
      ID 'P_GROUP' DUMMY
      ID 'ACTVT' FIELD '03'.
    allowed = xsdbool( sy-subrc = 0 ).
  ENDMETHOD.

  METHOD includes.
    DATA mask TYPE string.
    CASE owner-object.
      WHEN 'PROG'.
        APPEND owner-obj_name TO names.
        RETURN.
      WHEN 'FUGR'.
        DATA(group) = CONV string( owner-obj_name ).
        DATA namespace TYPE string.
        IF group(1) = '/'.
          FIND FIRST OCCURRENCE OF '/' IN SECTION OFFSET 1 OF group MATCH OFFSET DATA(separator).
          IF sy-subrc <> 0.
            RETURN.
          ENDIF.
          namespace = substring( val = group len = separator + 1 ).
          group = substring( val = group off = separator + 1 ).
        ENDIF.
        APPEND |{ namespace }SAPL{ group }| TO names.
        mask = |{ namespace }L{ group }|.
      WHEN 'CLAS' OR 'INTF'.
        mask = |{ owner-obj_name WIDTH = 30 PAD = '=' }|.
      WHEN OTHERS.
        RETURN.
    ENDCASE.
    REPLACE ALL OCCURRENCES OF '#' IN mask WITH '##'.
    REPLACE ALL OCCURRENCES OF '_' IN mask WITH '#_'.
    REPLACE ALL OCCURRENCES OF '%' IN mask WITH '#%'.
    mask = mask && COND string( WHEN owner-object = 'FUGR' THEN '___' ELSE '%' ).
    SELECT name FROM trdir WHERE name LIKE @mask ESCAPE '#'
      ORDER BY name APPENDING TABLE @names.
    IF owner-object = 'CLAS'.
      " CS is the combined class source. Search individual includes when
      " method implementations are available separately.
      DATA(prefix) = |{ owner-obj_name WIDTH = 30 PAD = '=' }|.
      LOOP AT names INTO DATA(name).
        IF name+30(2) = 'CM'.
          DELETE names WHERE table_line = |{ prefix }CS|.
          EXIT.
        ENDIF.
      ENDLOOP.
    ENDIF.
  ENDMETHOD.
ENDCLASS.
