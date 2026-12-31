/**
 * @file Support for the Evie programming language.
 * @author Hassan <mail@hxkhan.dev>
 * @license Apache-2.0
 */

/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

// The grammar follows Evie's own parser (parser/parser.go in hxkhan/evie).
// Binary operators have the precedence that parser gives them; a prefix
// operator binds tighter than any of them, and a call, member or index tighter
// still.
const PREC = {
  or: 1,
  and: 2,
  compare: 3, // < > <= >= == != and is
  add: 4,
  multiply: 5,
  unary: 6,
  postfix: 7,
};

export default grammar({
  name: "evie",

  word: $ => $.identifier,

  extras: $ => [/\s/, $.comment],

  supertypes: $ => [$.statement, $.expression],

  rules: {
    source_file: $ => seq(
      optional($.package_clause),
      repeat(choice($.statement, ';')),
    ),

    // package main imports("io", "./math" as mymath)
    package_clause: $ => seq(
      'package',
      field('name', $.identifier),
      optional($.import_list),
    ),

    import_list: $ => seq('imports', '(', commaSep($.import_spec), ')'),

    import_spec: $ => seq(
      field('path', $.string),
      optional(seq('as', field('alias', $.identifier))),
    ),

    // --- Statements ---

    statement: $ => choice(
      $.function_declaration,
      $.class_declaration,
      $.variable_declaration,
      $.assignment_statement,
      $.update_statement,
      $.if_statement,
      $.while_statement,
      $.for_statement,
      $.switch_statement,
      $.atomic_statement,
      $.return_statement,
      $.break_statement,
      $.continue_statement,
      $.echo_statement,
      $.expression_statement,
    ),

    expression_statement: $ => $.expression,

    block: $ => seq('{', repeat(choice($.statement, ';')), '}'),

    // x := 1, const x := 1 and var x := 1; only var makes a binding that can
    // be assigned again
    variable_declaration: $ => seq(
      optional(field('kind', choice('var', 'const'))),
      field('name', $.identifier),
      ':=',
      field('value', $.expression),
    ),

    assignment_statement: $ => seq(
      field('left', $.expression),
      field('operator', choice('=', '+=', '-=', '*=', '/=', '%=')),
      field('right', $.expression),
    ),

    // x++ and x-- add or take away one; they are statements and have no value
    update_statement: $ => seq(
      field('target', $.expression),
      field('operator', choice('++', '--')),
    ),

    // `fn name() {}` at the start of a statement declares name; anywhere else
    // it is a value
    function_declaration: $ => prec(1, seq(
      'fn',
      field('name', $.identifier),
      field('parameters', $.parameter_list),
      $._function_body,
    )),

    _function_body: $ => choice(
      field('body', $.block),
      seq('=>', field('body', $._arrow_body)),
    ),

    // an arrow body is a value, or an assignment, update or echo, as in
    // `fn reset() => this.n = 0`
    _arrow_body: $ => prec.right(choice(
      $.expression,
      $.assignment_statement,
      $.update_statement,
      $.echo_statement,
    )),

    parameter_list: $ => seq(
      '(',
      commaSep(choice($.identifier, $.variadic_parameter)),
      ')',
    ),

    variadic_parameter: $ => seq('...', field('name', $.identifier)),

    // class Dog(name, age) : Animal { ... }
    class_declaration: $ => seq(
      'class',
      optional(field('name', $.identifier)),
      field('fields', $.parameter_list),
      optional(seq(':', field('parent', $.identifier))),
      field('body', $.block),
    ),

    if_statement: $ => seq(
      'if',
      field('condition', $.expression),
      field('consequence', $.block),
      optional(seq('else', field('alternative', choice($.block, $.if_statement)))),
    ),

    while_statement: $ => seq(
      'while',
      field('condition', $.expression),
      field('body', $.block),
    ),

    // for x in xs, for i, x in xs, for (i, x) in xs and for (x in xs)
    for_statement: $ => seq(
      'for',
      choice(
        seq($._for_variables, 'in', field('collection', $.expression)),
        seq('(', $._for_variables, ')', 'in', field('collection', $.expression)),
        seq('(', $._for_variables, 'in', field('collection', $.expression), ')'),
      ),
      field('body', $.block),
    ),

    _for_variables: $ => choice(
      field('item', $.identifier),
      seq(field('index', $.identifier), ',', field('item', $.identifier)),
    ),

    // switch x { case 1, 2: ... default: ... }; without a value each case is
    // a condition
    switch_statement: $ => seq(
      'switch',
      optional(field('value', $.expression)),
      field('body', $.switch_body),
    ),

    // `switch {` always opens the cases, never an object to switch on
    switch_body: $ => prec(1, seq(
      '{',
      repeat(choice($.case_clause, $.default_clause)),
      '}',
    )),

    case_clause: $ => seq(
      'case',
      field('value', $.expression),
      repeat(seq(',', field('value', $.expression))),
      choice(':', '=>'),
      repeat(choice($.statement, ';')),
    ),

    default_clause: $ => seq(
      'default',
      choice(':', '=>'),
      repeat(choice($.statement, ';')),
    ),

    atomic_statement: $ => seq('atomic', field('body', $.block)),

    // the value must start on the line of the keyword; the grammar cannot
    // see line breaks, so it takes a value that follows on the next line too
    return_statement: $ => prec.right(seq('return', optional($.expression))),
    break_statement: _ => 'break',
    continue_statement: _ => 'continue',
    echo_statement: $ => seq('echo', $.expression),

    // --- Expressions ---

    expression: $ => choice(
      $.identifier,
      $.number,
      $.string,
      $.raw_string,
      $.template_string,
      $.nil,
      $.true,
      $.false,
      $.super,
      $.array,
      $.object,
      $.function_expression,
      $.parenthesized_expression,
      $.unary_expression,
      $.binary_expression,
      $.is_expression,
      $.call_expression,
      $.member_expression,
      $.index_expression,
      $.slice_expression,
      $.exists_expression,
      $.go_expression,
      $.await_expression,
      $.await_group_expression,
      $.catch_expression,
      $.throw_expression,
    ),

    nil: _ => 'nil',
    true: _ => 'true',
    false: _ => 'false',
    super: _ => 'super',

    parenthesized_expression: $ => seq('(', $.expression, ')'),

    function_expression: $ => seq(
      'fn',
      optional(field('name', $.identifier)),
      field('parameters', $.parameter_list),
      $._function_body,
    ),

    unary_expression: $ => prec(PREC.unary, seq(
      field('operator', choice('!', '-', '+')),
      field('operand', $.expression),
    )),

    binary_expression: $ => {
      /** @type {[number, string][]} */
      const table = [
        [PREC.or, '||'],
        [PREC.and, '&&'],
        [PREC.compare, '=='],
        [PREC.compare, '!='],
        [PREC.compare, '<'],
        [PREC.compare, '<='],
        [PREC.compare, '>'],
        [PREC.compare, '>='],
        [PREC.add, '+'],
        [PREC.add, '-'],
        [PREC.multiply, '*'],
        [PREC.multiply, '/'],
        [PREC.multiply, '%'],
      ];
      return choice(...table.map(([precedence, operator]) => prec.left(precedence, seq(
        field('left', $.expression),
        field('operator', operator),
        field('right', $.expression),
      ))));
    },

    // x is Dog, x is string
    is_expression: $ => prec.left(PREC.compare, seq(
      field('value', $.expression),
      'is',
      field('type', $.expression),
    )),

    // A '(' or '[' that starts a line starts a new statement in Evie; it does
    // not call or index what the line before ended with. The grammar gets
    // close to that by taking them as a call or an index only when they touch
    // what they follow.
    call_expression: $ => prec(PREC.postfix, seq(
      field('function', $.expression),
      field('arguments', $.argument_list),
    )),

    argument_list: $ => seq(
      token.immediate(prec(1, '(')),
      commaSep($.expression),
      ')',
    ),

    // a member may be named like a keyword, as in task.await()
    member_expression: $ => prec(PREC.postfix, seq(
      field('object', $.expression),
      '.',
      field('property', $.identifier),
    )),

    index_expression: $ => prec(PREC.postfix, seq(
      field('object', $.expression),
      token.immediate(prec(1, '[')),
      field('index', $.expression),
      ']',
    )),

    // xs[1:3], xs[:3], xs[1:] and xs[:]
    slice_expression: $ => prec(PREC.postfix, seq(
      field('object', $.expression),
      token.immediate(prec(1, '[')),
      optional(field('start', $.expression)),
      ':',
      optional(field('end', $.expression)),
      ']',
    )),

    // obj.key? and xs[10]? ask whether the member or index exists
    exists_expression: $ => prec(PREC.postfix, seq($.expression, '?')),

    go_expression: $ => prec(PREC.unary, seq('go', $.expression)),

    await_expression: $ => prec(PREC.unary, seq('await', $.expression)),

    // await.all(a, b), await.any(a, b), await.race(a, b), await.timeout(t, ms)
    await_group_expression: $ => seq(
      'await',
      '.',
      field('kind', alias(choice('all', 'any', 'race', 'timeout'), $.identifier)),
      field('arguments', alias($._spaced_argument_list, $.argument_list)),
    ),

    // nothing else can follow await.all, so its '(' may stand apart
    _spaced_argument_list: $ => seq('(', commaSep($.expression), ')'),

    // catch(risky()) and catch { ... } give the error that was thrown, or nil
    catch_expression: $ => seq(
      'catch',
      choice(
        seq('(', field('body', $.expression), ')'),
        field('body', $.block),
      ),
    ),

    throw_expression: $ => prec.right(seq('throw', optional($.expression))),

    array: $ => seq('[', commaSep($.expression), ']'),

    object: $ => seq('{', commaSep($.pair), '}'),

    // a key may be named like a keyword
    pair: $ => seq(
      field('key', $.identifier),
      ':',
      field('value', $.expression),
    ),

    // --- Literals ---

    identifier: _ => /[\p{L}_][\p{L}\p{Nd}_]*/,

    number: _ => /\d+(\.\d+)?([eE][+-]?\d+)?/,

    string: $ => seq(
      '"',
      repeat(choice(
        alias(token.immediate(prec(1, /[^"\\]+/)), $.string_content),
        $.escape_sequence,
      )),
      token.immediate('"'),
    ),

    // r"\d+": nothing inside is an escape
    raw_string: _ => token(seq('r"', /[^"]*/, '"')),

    // `Hello {name}`
    template_string: $ => seq(
      '`',
      repeat(choice(
        alias(token.immediate(prec(1, /[^`\\{]+/)), $.string_content),
        $.escape_sequence,
        $.interpolation,
      )),
      token.immediate('`'),
    ),

    interpolation: $ => seq(token.immediate('{'), $.expression, '}'),

    escape_sequence: _ => token.immediate(/\\(.|\n)/),

    comment: _ => token(choice(
      seq('//', /[^\n]*/),
      seq('/*', /[^*]*\*+([^/*][^*]*\*+)*/, '/'),
    )),
  },
});

/**
 * A comma-separated list that may be empty and may end with a comma
 *
 * @param {RuleOrLiteral} rule
 */
function commaSep(rule) {
  return optional(seq(rule, repeat(seq(',', rule)), optional(',')));
}
