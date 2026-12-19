// lang.js — the games are played by typing code. This module reads a small,
// real subset of each language and turns it into game commands.
//
// Supported in every dialect: method calls on game objects, a global help(),
// numbers, strings, booleans, the Dir enum and counted for-loops (nestable).
//
//   python   hero.move("north", 3)            for i in range(3): hero.attack()
//   java     hero.move(Dir.NORTH, 3);         for (int i = 0; i < 3; i++) { hero.attack(); }
//   go       hero.Move(North, 3)              for i := 0; i < 3; i++ { hero.Attack() }
//   rust     hero.move_to(Dir::North, 3);     for _ in 0..3 { hero.attack(); }
//   cpp      hero.move(Dir::North, 3);        for (int i = 0; i < 3; i++) { hero.attack(); }
//   bash     hero move north 3                for i in {1..3}; do hero attack; done
//   pwsh     $hero.Move("North", 3)           1..3 | ForEach-Object { $hero.Attack() }
//   sql      CALL hero.move('north', 3);      SELECT hero.attack() FROM generate_series(1, 3);
//   kql      hero | invoke move("north", 3)   range i from 1 to 3 step 1 | invoke hero.attack()
//   yaml     hero.move: [north, 3]            {repeat: 3, do: [hero.attack]}
//
// Mistakes produce errors phrased like that language's own compiler or
// interpreter, so the game doubles as syntax practice.
//
//   SH.lang.dialect(id) -> dialect          SH.lang.run(dialectId, source, schema)
//   -> { ok: true, commands: [{ obj, method, args }] } | { ok: false, error }
//   SH.lang.format(dialectId, obj, method, args) -> a call written in that language
//
// schema: { objects: { hero: { type: "Hero", methods: { move: { args: ["dir", "int?"], doc } } } },
//           globals: { help: ["game", "help"] } }
// Arg types: dir, int, str, bool, letter (a multiple-choice answer: 'B', "B" or 2).
(function (root) {
  "use strict";
  var SH = (root.StudyHub = root.StudyHub || {});

  var DIRS = ["north", "south", "east", "west"];
  var DIR_ALIASES = { up: "north", down: "south", right: "east", left: "west", n: "north", s: "south", e: "east", w: "west" };
  var MAX_COMMANDS = 120;
  var MAX_LOOP = 25;

  // ---------------------------------------------------------------- naming
  function words(snake) { return snake.split("_"); }
  function camel(snake) {
    return words(snake).map(function (w, i) { return i ? w.charAt(0).toUpperCase() + w.slice(1) : w; }).join("");
  }
  function pascal(snake) {
    return words(snake).map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join("");
  }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ---------------------------------------------------------------- dialects
  var DIALECTS = {
    python: {
      id: "python", name: "Python", prompt: ">>>", cont: "...", comment: "#",
      method: function (m) { return m; },
      dir: function (d) { return '"' + d + '"'; },
      bool: function (b) { return b ? "True" : "False"; },
      str: function (s) { return '"' + s + '"'; },
      letter: function (l) { return '"' + l + '"'; },
      end: "",
      loop: function (n, body) { return "for i in range(" + n + "): " + body; },
      // Rust's `move` is a keyword, so its hero method is move_to; the others keep move.
      rename: {},
    },
    java: {
      id: "java", name: "Java", prompt: "jshell>", cont: "   ...>", comment: "//",
      method: camel,
      dir: function (d) { return "Dir." + d.toUpperCase(); },
      bool: function (b) { return b ? "true" : "false"; },
      str: function (s) { return '"' + s + '"'; },
      letter: function (l) { return "'" + l + "'"; },
      end: ";",
      loop: function (n, body) { return "for (int i = 0; i < " + n + "; i++) { " + body + " }"; },
      rename: {},
    },
    go: {
      id: "go", name: "Go", prompt: "go>", cont: "...", comment: "//",
      method: pascal,
      dir: function (d) { return cap(d); },
      bool: function (b) { return b ? "true" : "false"; },
      str: function (s) { return '"' + s + '"'; },
      letter: function (l) { return "'" + l + "'"; },
      end: "",
      loop: function (n, body) { return "for i := 0; i < " + n + "; i++ { " + body + " }"; },
      rename: {},
    },
    rust: {
      id: "rust", name: "Rust", prompt: "rust>", cont: "...", comment: "//",
      method: function (m) { return m; },
      dir: function (d) { return "Dir::" + cap(d); },
      bool: function (b) { return b ? "true" : "false"; },
      str: function (s) { return '"' + s + '"'; },
      letter: function (l) { return "'" + l + "'"; },
      end: ";",
      loop: function (n, body) { return "for _ in 0.." + n + " { " + body + " }"; },
      rename: { move: "move_to" },
    },
    cpp: {
      id: "cpp", name: "C++", prompt: "cling>", cont: "...", comment: "//",
      method: function (m) { return m; },
      dir: function (d) { return "Dir::" + cap(d); },
      bool: function (b) { return b ? "true" : "false"; },
      str: function (s) { return '"' + s + '"'; },
      letter: function (l) { return "'" + l + "'"; },
      end: ";",
      loop: function (n, body) { return "for (int i = 0; i < " + n + "; i++) { " + body + " }"; },
      rename: {},
    },
    // Shell dialects. Bash: objects are commands, methods are subcommands, args are words.
    bash: {
      id: "bash", name: "Bash", prompt: "$", cont: ">", comment: "#",
      method: function (m) { return m; },
      dir: function (d) { return d; },
      bool: function (b) { return b ? "true" : "false"; },
      str: function (s) { return /[\s"'$;|&<>()]/.test(s) || !s ? '"' + s + '"' : s; },
      letter: function (l) { return l; },
      end: "",
      loop: function (n, body) { return "for i in {1.." + n + "}; do " + body + "; done"; },
      call: function (obj, m, parts) { return (obj ? obj + " " : "") + m + (parts.length ? " " + parts.join(" ") : ""); },
      label: function (obj, m) { return (obj ? obj + " " : "") + m; },
      rename: {},
    },
    // PowerShell: $variables, PascalCase methods matched case-insensitively, strings for directions.
    powershell: {
      id: "powershell", name: "PowerShell", prompt: "PS>", cont: ">>", comment: "#", ci: true,
      method: pascal,
      dir: function (d) { return '"' + cap(d) + '"'; },
      bool: function (b) { return b ? "$true" : "$false"; },
      str: function (s) { return '"' + s + '"'; },
      letter: function (l) { return "'" + l + "'"; },
      end: "",
      loop: function (n, body) { return "1.." + n + " | ForEach-Object { " + body + " }"; },
      call: function (obj, m, parts) { return (obj ? "$" + obj + "." : "") + m + "(" + parts.join(", ") + ")"; },
      label: function (obj, m) { return (obj ? "$" + obj + "." : "") + m; },
      rename: {},
    },
    // SQL: game objects are schemas, methods are stored procedures (CALL) or functions (SELECT).
    sql: {
      id: "sql", name: "SQL", prompt: "game=#", cont: "game-#", comment: "--", ci: true,
      method: function (m) { return m; },
      dir: function (d) { return "'" + d + "'"; },
      bool: function (b) { return b ? "TRUE" : "FALSE"; },
      str: function (s) { return "'" + String(s).replace(/'/g, "''") + "'"; },
      letter: function (l) { return "'" + l + "'"; },
      end: ";",
      loop: function (n, body) { return body.replace(/^CALL /, "SELECT ").replace(/;$/, "") + " FROM generate_series(1, " + n + ");"; },
      call: function (obj, m, parts) { return "CALL " + (obj ? obj + "." : "") + m + "(" + parts.join(", ") + ");"; },
      label: function (obj, m) { return (obj ? obj + "." : "") + m; },
      rename: {},
    },
    // KQL: objects are tables piped into invoke; range … | invoke repeats.
    kql: {
      id: "kql", name: "KQL", prompt: "kusto>", cont: "     |", comment: "//",
      method: function (m) { return m; },
      dir: function (d) { return '"' + d + '"'; },
      bool: function (b) { return b ? "true" : "false"; },
      str: function (s) { return '"' + s + '"'; },
      letter: function (l) { return '"' + l + '"'; },
      end: "",
      loop: function (n, body) { return "range i from 1 to " + n + " step 1 | invoke " + body.replace(/^(\w+) \| invoke /, "$1."); },
      call: function (obj, m, parts) { return (obj ? obj + " | invoke " : "") + m + "(" + parts.join(", ") + ")"; },
      label: function (obj, m) { return (obj ? obj + "." : "") + m; },
      rename: {},
    },
    // YAML: each step is `object.method: args`; lists of steps and repeat blocks.
    yaml: {
      id: "yaml", name: "YAML", prompt: "yaml>", cont: "   ..", comment: "#",
      method: function (m) { return m; },
      dir: function (d) { return d; },
      bool: function (b) { return b ? "true" : "false"; },
      str: function (s) { return /^[A-Za-z][\w ]*$/.test(s) && !/^(true|false|null|yes|no|on|off)$/i.test(s) ? s : '"' + s + '"'; },
      letter: function (l) { return l; },
      end: "",
      loop: function (n, body) { return "{repeat: " + n + ", do: [" + (/: /.test(body) ? "{" + body + "}" : body) + "]}"; },
      call: function (obj, m, parts) {
        var k = (obj ? obj + "." : "") + m;
        return !parts.length ? k : parts.length === 1 ? k + ": " + parts[0] : k + ": [" + parts.join(", ") + "]";
      },
      label: function (obj, m) { return (obj ? obj + "." : "") + m; },
      rename: {},
    },
  };

  function sameName(d, a, b) {
    return d.ci ? String(a).toLowerCase() === String(b).toLowerCase() : a === b;
  }

  function methodName(d, canon) {
    return d.method(d.rename[canon] || canon);
  }

  // ---------------------------------------------------------------- errors
  function GameError(msg) { this.message = msg; }

  var ERR = {
    python: {
      syntax: function (t, why) { return "File \"<console>\", line " + t.line + "\n  SyntaxError: " + (why || "invalid syntax"); },
      name: function (n, sug) { return "NameError: name '" + n + "' is not defined" + (sug ? ". Did you mean: '" + sug + "'?" : ""); },
      method: function (type, n, sug) { return "AttributeError: '" + type + "' object has no attribute '" + n + "'" + (sug ? ". Did you mean: '" + sug + "'?" : ""); },
      count: function (m, lo, hi, got) {
        return "TypeError: " + m + "() takes " + (lo === hi ? lo : lo + " to " + hi) + " positional argument" + (hi === 1 ? "" : "s") + " but " + got + (got === 1 ? " was" : " were") + " given";
      },
      type: function (m, want, got, hint) { return "TypeError: " + m + "() expected " + want + ", got " + got + (hint ? " — try " + hint : ""); },
      value: function (msg) { return "ValueError: " + msg; },
      semi: null,
      indent: function (t) { return "File \"<console>\", line " + t.line + "\n  IndentationError: expected an indented block"; },
      tooMany: function () { return "RecursionError: that program issues too many commands (max " + MAX_COMMANDS + ")"; },
    },
    java: {
      syntax: function (t, why) { return "|  Error:\n|  " + (why || "illegal start of expression") + "\n|  " + (t.text || "<EOF>"); },
      name: function (n, sug) { return "|  Error:\n|  cannot find symbol\n|    symbol:   variable " + n + (sug ? "\n|  (did you mean " + sug + "?)" : ""); },
      method: function (type, n, sug) { return "|  Error:\n|  cannot find symbol\n|    symbol:   method " + n + "\n|    location: class " + type + (sug ? "\n|  (did you mean " + sug + "?)" : ""); },
      count: function (m, lo, hi, got) { return "|  Error:\n|  method " + m + " cannot be applied to given types;\n|    required: " + (lo === hi ? lo : lo + "–" + hi) + " argument(s)\n|    found:    " + got + " argument(s)"; },
      type: function (m, want, got, hint) { return "|  Error:\n|  incompatible types: " + got + " cannot be converted to " + want + (hint ? "\n|  (try " + hint + ")" : ""); },
      value: function (msg) { return "|  Exception java.lang.IllegalArgumentException: " + msg; },
      semi: function (t) { return "|  Error:\n|  ';' expected" + (t ? "\n|  before: " + (t.text || "<EOF>") : ""); },
      tooMany: function () { return "|  Exception java.lang.IllegalStateException: too many commands (max " + MAX_COMMANDS + ")"; },
    },
    go: {
      syntax: function (t, why) { return "./prog.go:" + t.line + ":" + t.col + ": syntax error: " + (why || "unexpected " + (t.text || "newline")); },
      name: function (n, sug) { return "./prog.go: undefined: " + n + (sug ? " (did you mean " + sug + "?)" : ""); },
      method: function (type, n, sug, obj) {
        return "./prog.go: " + (obj || "x") + "." + n + " undefined (type *" + type + " has no field or method " + n + (sug ? ", but does have " + sug : "") + ")";
      },
      count: function (m, lo, hi, got) { return "./prog.go: " + (got < lo ? "not enough" : "too many") + " arguments in call to " + m + "\n\thave " + got + "\n\twant " + (lo === hi ? lo : lo + "–" + hi); },
      type: function (m, want, got, hint) { return "./prog.go: cannot use " + got + " as " + want + " value in argument to " + m + (hint ? " (try " + hint + ")" : ""); },
      value: function (msg) { return "panic: " + msg; },
      semi: null,
      tooMany: function () { return "panic: too many commands (max " + MAX_COMMANDS + ")"; },
    },
    rust: {
      syntax: function (t, why) { return "error: " + (why || "expected expression, found `" + (t.text || "<eof>") + "`") + "\n --> src/main.rs:" + t.line + ":" + t.col; },
      name: function (n, sug) { return "error[E0425]: cannot find value `" + n + "` in this scope" + (sug ? "\n  help: a similar name exists: `" + sug + "`" : ""); },
      method: function (type, n, sug) { return "error[E0599]: no method named `" + n + "` found for struct `" + type + "` in the current scope" + (sug ? "\n  help: there is a method with a similar name: `" + sug + "`" : ""); },
      count: function (m, lo, hi, got) { return "error[E0061]: this method takes " + (lo === hi ? lo : lo + " to " + hi) + " argument" + (hi === 1 ? "" : "s") + " but " + got + " argument" + (got === 1 ? " was" : "s were") + " supplied"; },
      type: function (m, want, got, hint) { return "error[E0308]: mismatched types\n  expected `" + want + "`, found " + got + (hint ? "\n  help: try " + hint : ""); },
      value: function (msg) { return "thread 'main' panicked: " + msg; },
      semi: function (t) { return "error: expected `;`, found `" + ((t && t.text) || "<eof>") + "`"; },
      tooMany: function () { return "thread 'main' panicked: too many commands (max " + MAX_COMMANDS + ")"; },
    },
    cpp: {
      syntax: function (t, why) { return "input_line_" + t.line + ":" + t.col + ": error: " + (why || "expected expression"); },
      name: function (n, sug) { return "error: use of undeclared identifier '" + n + "'" + (sug ? "; did you mean '" + sug + "'?" : ""); },
      method: function (type, n, sug) { return "error: no member named '" + n + "' in '" + type + "'" + (sug ? "; did you mean '" + sug + "'?" : ""); },
      count: function (m, lo, hi, got) { return "error: no matching member function for call to '" + m + "'\n  note: candidate function not viable: requires " + (lo === hi ? lo : lo + " to " + hi) + " argument(s), but " + got + " were provided"; },
      type: function (m, want, got, hint) { return "error: no viable conversion from " + got + " to '" + want + "'" + (hint ? "\n  note: try " + hint : ""); },
      value: function (msg) { return "terminate called after throwing an instance of 'std::invalid_argument'\n  what(): " + msg; },
      semi: function () { return "error: expected ';' after expression"; },
      tooMany: function () { return "terminate called: too many commands (max " + MAX_COMMANDS + ")"; },
    },
    bash: {
      syntax: function (t, why) { return "bash: line " + (t.line || 1) + ": syntax error near unexpected token `" + (t.text || "newline") + "'" + (why ? "\n  hint: " + why : ""); },
      name: function (n, sug) { return "bash: " + n + ": command not found" + (sug ? "\n  did you mean: " + sug : ""); },
      method: function (type, n, sug, obj) { return "bash: " + (obj || type) + ": unknown subcommand '" + n + "'" + (sug ? " (did you mean '" + sug + "'?)" : ""); },
      count: function (m, lo, hi, got) { return "bash: " + m + ": " + (got < lo ? "missing argument" : "too many arguments") + " (expects " + (lo === hi ? lo : lo + "–" + hi) + ", got " + got + ")"; },
      type: function (m, want, got, hint) { return "bash: " + m + ": " + got + ": invalid " + want + (hint ? " (try " + hint + ")" : ""); },
      value: function (msg) { return "bash: " + msg; },
      tooMany: function () { return "bash: too many commands (max " + MAX_COMMANDS + ")"; },
    },
    powershell: {
      syntax: function (t, why) { return "ParserError: (" + (t.line || 1) + ":" + (t.col || 1) + ") " + (why || "Unexpected token '" + (t.text || "<end of input>") + "' in expression or statement."); },
      name: function (n, sug) {
        return n.charAt(0) === "$"
          ? "InvalidOperation: The variable '" + n + "' cannot be retrieved because it has not been set." + (sug ? " Did you mean " + sug + "?" : "")
          : n + ": The term '" + n + "' is not recognized as a name of a cmdlet, function, script file, or executable program." + (sug ? "\n  Suggestion: " + sug : "");
      },
      method: function (type, n, sug) { return "InvalidOperation: Method invocation failed because [" + type + "] does not contain a method named '" + n + "'." + (sug ? " Did you mean '" + sug + "'?" : ""); },
      count: function (m, lo, hi, got) { return 'MethodException: Cannot find an overload for "' + m.replace(/^.*\./, "") + '" and the argument count: "' + got + '". (expects ' + (lo === hi ? lo : lo + "–" + hi) + ")"; },
      type: function (m, want, got, hint) { return 'MethodArgumentConversionInvalidCastArgument: Cannot convert argument with value ' + got + ' for "' + m + '" to type "' + want + '".' + (hint ? " Try " + hint + "." : ""); },
      value: function (msg) { return "MethodInvocationException: " + msg; },
      tooMany: function () { return "InvalidOperation: too many commands (max " + MAX_COMMANDS + ")"; },
    },
    sql: {
      syntax: function (t, why) { return 'ERROR:  syntax error at or near "' + (t.text || "end of input") + '"\nLINE ' + (t.line || 1) + (why ? "\nHINT:  " + why : ""); },
      name: function (n, sug) { return 'ERROR:  schema or function "' + n + '" does not exist' + (sug ? "\nHINT:  Perhaps you meant " + sug + "." : ""); },
      method: function (type, n, sug, obj) { return "ERROR:  procedure " + (obj || type) + "." + n + "() does not exist" + (sug ? "\nHINT:  Perhaps you meant " + (obj || type) + "." + sug + "()." : ""); },
      count: function (m, lo, hi, got) { return "ERROR:  procedure " + m + "(" + got + " argument" + (got === 1 ? "" : "s") + ") does not exist\nHINT:  No procedure matches the given name and argument types — it takes " + (lo === hi ? lo : lo + " to " + hi) + "."; },
      type: function (m, want, got, hint) { return "ERROR:  invalid input syntax for type " + want + ": " + got + " (in " + m + ")" + (hint ? "\nHINT:  try " + hint : ""); },
      value: function (msg) { return "ERROR:  " + msg; },
      semi: function () { return "ERROR:  syntax error — end each statement with ;"; },
      tooMany: function () { return "ERROR:  statement issues too many commands (max " + MAX_COMMANDS + ")"; },
    },
    kql: {
      syntax: function (t, why) { return "Syntax error: A recognition error occurred in the query at (" + (t.line || 1) + ":" + (t.col || 1) + ") near '" + (t.text || "<end>") + "'." + (why ? "\n  " + why : ""); },
      name: function (n, sug) { return "Semantic error: '" + n + "' could not be resolved." + (sug ? " Did you mean '" + sug + "'?" : ""); },
      method: function (type, n, sug, obj) { return "Semantic error: Function '" + n + "' is not defined for table '" + (obj || type) + "'." + (sug ? " Did you mean '" + sug + "'?" : ""); },
      count: function (m, lo, hi, got) { return "Semantic error: Function '" + m + "' expects " + (lo === hi ? lo : lo + " to " + hi) + " argument(s), but " + got + " were provided."; },
      type: function (m, want, got, hint) { return "Semantic error: Argument of '" + m + "' must be of type " + want + ", but " + got + " was given." + (hint ? " Try " + hint + "." : ""); },
      value: function (msg) { return "Query execution error: " + msg; },
      tooMany: function () { return "Query execution error: too many commands (max " + MAX_COMMANDS + ")"; },
    },
    yaml: {
      syntax: function (t, why) { return "yaml: line " + (t.line || 1) + ": " + (why || "did not find expected key"); },
      name: function (n, sug) { return "yaml: unknown key '" + n + "'" + (sug ? " (did you mean '" + sug + "'?)" : ""); },
      method: function (type, n, sug, obj) { return "yaml: '" + (obj || type) + "' has no action '" + n + "'" + (sug ? " (did you mean '" + (obj || type) + "." + sug + "'?)" : ""); },
      count: function (m, lo, hi, got) { return "yaml: " + m + " takes " + (lo === hi ? lo : lo + " to " + hi) + " value(s), got " + got + (hi > 1 ? " — use a list: " + m + ": [a, b]" : ""); },
      type: function (m, want, got, hint) { return "yaml: " + m + ": cannot use " + got + " as " + want + (hint ? " (try " + hint + ")" : ""); },
      value: function (msg) { return "yaml: " + msg; },
      tooMany: function () { return "yaml: too many commands (max " + MAX_COMMANDS + ")"; },
    },
  };

  // ---------------------------------------------------------------- tokenizer
  // Token types: id, num, str, char, op, nl (newline, kept for Python and Go), eof.
  function tokenize(src, d) {
    var toks = [];
    var i = 0, line = 1, col = 1, n = src.length;
    var lineStart = true, indent = 0;
    function push(type, text, value, extra) {
      var t = { type: type, text: text, value: value, line: line, col: col, indent: indent, first: lineStart };
      if (extra) for (var k in extra) t[k] = extra[k];
      toks.push(t);
      lineStart = false;
    }
    var OPS = ["..=", "::", "..", ":=", "++", "+=", "<=", ">=", "->", "==", "(", ")", "{", "}", "[", "]", ";", ",", ".", ":", "=", "<", ">", "+", "-", "*", "/", "&", "!", "|", "%"];
    while (i < n) {
      var ch = src[i];
      if (ch === "\n") {
        push("nl", "newline");
        i++; line++; col = 1; lineStart = true; indent = 0;
        continue;
      }
      if (ch === " " || ch === "\t" || ch === "\r") {
        if (lineStart) indent += ch === "\t" ? 4 : ch === " " ? 1 : 0;
        i++; col++;
        continue;
      }
      if (src.substr(i, d.comment.length) === d.comment) {
        while (i < n && src[i] !== "\n") { i++; col++; }
        continue;
      }
      if (/[0-9]/.test(ch)) {
        var j = i;
        while (j < n && /[0-9_]/.test(src[j])) j++;
        // "0..3" — don't swallow the range operator as a decimal point
        var text = src.slice(i, j);
        push("num", text, parseInt(text.replace(/_/g, ""), 10));
        col += j - i; i = j;
        continue;
      }
      if (ch === "$" && d.id === "powershell") {
        var dv = i + 1;
        while (dv < n && /[A-Za-z0-9_]/.test(src[dv])) dv++;
        if (dv === i + 1) throw new GameError(ERR.powershell.syntax({ line: line, col: col, text: "$" }, "A variable name must follow '$', e.g. $hero."));
        push("id", src.slice(i, dv), src.slice(i + 1, dv), { dollar: true });
        col += dv - i; i = dv;
        continue;
      }
      if (/[A-Za-z_]/.test(ch)) {
        var k = i;
        while (k < n && /[A-Za-z0-9_]/.test(src[k])) k++;
        push("id", src.slice(i, k), src.slice(i, k));
        col += k - i; i = k;
        continue;
      }
      if (ch === '"' || ch === "'") {
        var q = ch, m = i + 1, out = "";
        while (m < n && src[m] !== "\n") {
          if (src[m] === q) {
            if (d.id === "sql" && src[m + 1] === q) { out += q; m += 2; continue; }
            break;
          }
          if (src[m] === "\\" && m + 1 < n && d.id !== "sql") { out += src[m + 1]; m += 2; continue; }
          out += src[m]; m++;
        }
        var startTok = { line: line, col: col, text: src.slice(i, m + 1) };
        if (src[m] !== q) {
          if (d.id === "powershell") throw new GameError(ERR.powershell.syntax(startTok, "The string is missing the terminator: " + q + "."));
          if (d.id === "sql") throw new GameError(q === "'" ? "ERROR:  unterminated quoted string at or near \"" + startTok.text + "\"" : "ERROR:  unterminated quoted identifier at or near \"" + startTok.text + "\"");
          if (d.id === "kql") throw new GameError(ERR.kql.syntax(startTok, "Unterminated string literal."));
          throw new GameError(d.id === "python" ? ERR.python.syntax(startTok, "unterminated string literal")
            : d.id === "java" ? ERR.java.syntax(startTok, q === "'" ? "unclosed character literal" : "unclosed string literal")
            : d.id === "go" ? ERR.go.syntax(startTok, q === "'" ? "rune literal not terminated" : "string literal not terminated")
            : d.id === "rust" ? ERR.rust.syntax(startTok, q === "'" ? "unterminated character literal" : "unterminated double quote string")
            : ERR.cpp.syntax(startTok, "missing terminating " + q + " character"));
        }
        if (d.id === "sql" && q === '"') {
          push("qid", src.slice(i, m + 1), out);
        } else if (q === "'" && d.id !== "python" && d.id !== "powershell" && d.id !== "sql" && d.id !== "kql") {
          if (out.length !== 1) {
            var why = d.id === "java" ? "unclosed character literal (use \"double quotes\" for strings)"
              : d.id === "go" ? "more than one character in rune literal (use \"double quotes\" for strings)"
              : d.id === "rust" ? "character literal may only contain one codepoint (use \"double quotes\" for strings)"
              : "multi-character character constant (use \"double quotes\" for strings)";
            throw new GameError(ERR[d.id].syntax(startTok, why));
          }
          push("char", src.slice(i, m + 1), out);
        } else {
          push("str", src.slice(i, m + 1), out);
        }
        col += m + 1 - i; i = m + 1;
        continue;
      }
      var op = null;
      for (var o = 0; o < OPS.length; o++) {
        if (src.substr(i, OPS[o].length) === OPS[o]) { op = OPS[o]; break; }
      }
      if (!op) throw new GameError((ERR[d.id] || ERR.python).syntax({ line: line, col: col, text: ch }, d.id === "python" ? "invalid character '" + ch + "'" : null));
      push("op", op, op);
      i += op.length; col += op.length;
    }
    push("eof", "", null);
    return toks;
  }

  // ---------------------------------------------------------------- parser
  // AST: { kind: "call", obj, name, args: [expr], tok } | { kind: "loop", count, body: [stmt], tok }
  // expr: { kind: "num"|"str"|"char"|"bool"|"dir"|"name"|"bad", value, text, tok }
  function Parser(toks, d) {
    this.t = toks; this.i = 0; this.d = d; this.E = ERR[d.id];
  }
  Parser.prototype.peek = function (o) { return this.t[Math.min(this.i + (o || 0), this.t.length - 1)]; };
  Parser.prototype.next = function () { return this.t[this.i++]; };
  Parser.prototype.is = function (type, text, o) {
    var t = this.peek(o);
    return t.type === type && (text === undefined || t.text === text);
  };
  Parser.prototype.skipNl = function () { while (this.is("nl")) this.i++; };
  Parser.prototype.expect = function (type, text, why) {
    var t = this.peek();
    if (t.type === type && (text === undefined || t.text === text)) return this.next();
    if (text === ";" && this.E.semi) throw new GameError(this.E.semi(t));
    throw new GameError(this.E.syntax(t, why || this.expectMsg(text || type, t)));
  };
  Parser.prototype.expectMsg = function (what, t) {
    var found = t.type === "eof" ? "end of input" : t.type === "nl" ? "newline" : t.text;
    switch (this.d.id) {
      case "python": return "invalid syntax (expected '" + what + "')";
      case "java": return "'" + what + "' expected";
      case "go": return "unexpected " + found + ", expected " + what;
      case "rust": return "expected `" + what + "`, found `" + found + "`";
      default: return "expected '" + what + "'";
    }
  };

  Parser.prototype.expr = function () {
    var t = this.next(), d = this.d;
    if (t.type === "op" && t.text === "-" && this.is("num")) {
      var nt = this.next();
      return { kind: "num", value: -nt.value, text: "-" + nt.text, tok: t };
    }
    if (t.type === "num") return { kind: "num", value: t.value, text: t.text, tok: t };
    if (t.type === "str") return { kind: "str", value: t.value, text: t.text, tok: t };
    if (t.type === "char") return { kind: "char", value: t.value, text: t.text, tok: t };
    if (t.type === "id") {
      if (d.id === "python" && (t.text === "True" || t.text === "False")) return { kind: "bool", value: t.text === "True", text: t.text, tok: t };
      if (d.id !== "python" && (t.text === "true" || t.text === "false")) return { kind: "bool", value: t.text === "true", text: t.text, tok: t };
      // Enum references: Dir.NORTH (Java), Dir::North (Rust, C++), North (Go)
      if (this.is("op", ".") && this.is("id", undefined, 1)) {
        this.next();
        var m = this.next();
        return { kind: "path", sep: ".", left: t.text, right: m.text, text: t.text + "." + m.text, tok: t };
      }
      if (this.is("op", "::") && this.is("id", undefined, 1)) {
        this.next();
        var r = this.next();
        return { kind: "path", sep: "::", left: t.text, right: r.text, text: t.text + "::" + r.text, tok: t };
      }
      return { kind: "name", value: t.text, text: t.text, tok: t };
    }
    throw new GameError(this.E.syntax(t));
  };

  Parser.prototype.call = function () {
    var first = this.expect("id");
    var obj = null, name = first.text, tok = first;
    if (this.is("op", "->")) {
      throw new GameError(this.d.id === "cpp"
        ? "error: member reference type '" + cap(first.text) + "' is not a pointer; did you mean to use '.'?"
        : this.E.syntax(this.peek()));
    }
    if (this.is("op", "::") && this.d.id !== "rust" && this.d.id !== "cpp") throw new GameError(this.E.syntax(this.peek()));
    if (this.is("op", ".") || ((this.d.id === "rust" || this.d.id === "cpp") && this.is("op", "::"))) {
      var sep = this.next();
      if (sep.text === "::") {
        throw new GameError(this.d.id === "rust"
          ? "error[E0599]: `" + first.text + "` is a value, not a type or module; call methods with `" + first.text + ".method()`"
          : "error: '" + first.text + "' is not a class, namespace, or enumeration; call methods with '" + first.text + ".method()'");
      }
      obj = first.text;
      var m = this.expect("id", undefined, this.d.id === "python" ? "invalid syntax" : null);
      name = m.text; tok = m;
    }
    if (!this.is("op", "(")) {
      var t = this.peek();
      if (t.type === "eof" || t.type === "nl" || (t.type === "op" && t.text === ";")) {
        // A bare reference like `hero.attack` or `help`: point at the missing call.
        var hint = (obj ? obj + "." : "") + name + "()";
        var msg = this.d.id === "python" ? "<bound method " + name + "> (you referenced it without calling it — add (): " + hint + ")"
          : this.d.id === "java" ? "|  Error:\n|  not a statement — did you mean " + hint + "?"
          : this.d.id === "go" ? "./prog.go: " + (obj ? obj + "." : "") + name + " (value of type func()) is not used — call it: " + hint
          : this.d.id === "rust" ? "error[E0615]: attempted to take value of method `" + name + "` — use parentheses to call it: `" + hint + "`"
          : "error: reference to non-static member function must be called; did you mean to call it with no arguments? " + hint;
        throw new GameError(msg);
      }
      this.expect("op", "(");
    }
    this.next(); // (
    var args = [];
    this.skipNlIfBracket();
    if (!this.is("op", ")")) {
      for (;;) {
        args.push(this.expr());
        this.skipNlIfBracket();
        if (this.is("op", ",")) { this.next(); this.skipNlIfBracket(); continue; }
        break;
      }
    }
    this.expect("op", ")");
    return { kind: "call", obj: obj, name: name, args: args, tok: tok };
  };
  Parser.prototype.skipNlIfBracket = function () { this.skipNl(); };

  // ---- Brace languages (Java, Go, Rust, C++)
  Parser.prototype.braceProgram = function () {
    var stmts = this.braceStmts(true);
    this.skipNl();
    this.expect("eof");
    return stmts;
  };
  Parser.prototype.braceStmts = function (top) {
    var out = [];
    for (;;) {
      this.skipNl();
      while (this.is("op", ";")) { this.next(); this.skipNl(); }
      if (this.is("eof") || this.is("op", "}")) break;
      out.push(this.braceStmt(top));
    }
    return out;
  };
  Parser.prototype.block = function () {
    this.skipNl();
    if (!this.is("op", "{")) {
      if (this.d.id === "go") throw new GameError(this.E.syntax(this.peek(), "unexpected " + (this.peek().text || "newline") + ", expected { after for clause"));
      if (this.d.id === "rust") throw new GameError("error: expected `{`, found `" + (this.peek().text || "<eof>") + "`\n  help: Rust loops need a block: `for _ in 0..3 { ... }`");
      // Java / C++: a single statement body is allowed
      return [this.braceStmt(false)];
    }
    this.next();
    var body = this.braceStmts(false);
    this.skipNl();
    this.expect("op", "}");
    return body;
  };
  Parser.prototype.braceStmt = function (top) {
    if (this.is("id", "for")) return this.braceLoop();
    if (this.is("id", "while") || this.is("id", "if") || this.is("id", "loop")) {
      throw new GameError(this.E.syntax(this.peek(), "the game console supports method calls and counted for-loops only"));
    }
    var c = this.call();
    var d = this.d.id;
    if (d === "java" || d === "cpp") {
      this.expect("op", ";");
    } else if (d === "rust") {
      // Rust: `;` separates statements; the last one in a block may omit it (tail expression).
      if (this.is("op", ";")) this.next();
      else {
        var save = this.i;
        this.skipNl();
        var endsBlock = this.is("eof") || this.is("op", "}");
        this.i = save;
        if (!endsBlock) throw new GameError(ERR.rust.semi(this.peekPastNl()));
      }
    } else {
      // Go: newline or ; ends a statement
      if (this.is("op", ";")) this.next();
      else if (!this.is("nl") && !this.is("eof") && !this.is("op", "}")) {
        throw new GameError(ERR.go.syntax(this.peek(), "unexpected " + this.peek().text + " at end of statement"));
      }
    }
    return c;
  };
  Parser.prototype.peekPastNl = function () {
    var j = this.i;
    while (this.t[j] && this.t[j].type === "nl") j++;
    return this.t[j] || this.t[this.t.length - 1];
  };
  Parser.prototype.num = function () {
    var t = this.peek();
    if (t.type !== "num") throw new GameError(this.E.syntax(t, this.d.id === "go" ? "unexpected " + (t.text || "newline") + ", expected a number" : "the loop bounds must be number literals"));
    return this.next().value;
  };
  Parser.prototype.braceLoop = function () {
    var tok = this.next(), d = this.d.id, count;
    if (d === "rust") {
      if (!this.is("id")) throw new GameError(ERR.rust.syntax(this.peek(), "expected pattern, found `" + this.peek().text + "`"));
      this.next();
      this.expect("id", "in");
      var a = this.num();
      var op = this.peek();
      if (!(op.type === "op" && (op.text === ".." || op.text === "..="))) throw new GameError(ERR.rust.syntax(op, "expected `..` range, e.g. `0..3`"));
      this.next();
      var b = this.num();
      count = b - a + (op.text === "..=" ? 1 : 0);
    } else if (d === "go") {
      if (this.is("id", "range")) { this.next(); count = this.num(); }
      else {
        var v = this.expect("id");
        if (this.is("op", ":=") && this.is("id", "range", 1)) { this.next(); this.next(); count = this.num(); }
        else {
          this.expect("op", ":=");
          var g0 = this.num();
          this.expect("op", ";");
          this.expect("id", v.text);
          var gop = this.next();
          if (!(gop.text === "<" || gop.text === "<=")) throw new GameError(ERR.go.syntax(gop, "use i < n in the loop condition"));
          var g1 = this.num();
          this.expect("op", ";");
          this.expect("id", v.text);
          if (this.is("op", "++")) this.next();
          else if (this.is("op", "+=")) { this.next(); if (this.num() !== 1) throw new GameError(ERR.go.syntax(tok, "step must be 1")); }
          else throw new GameError(ERR.go.syntax(this.peek(), "unexpected " + this.peek().text + ", expected i++"));
          count = g1 - g0 + (gop.text === "<=" ? 1 : 0);
        }
      }
    } else {
      // Java / C++
      this.expect("op", "(");
      var types = d === "java" ? ["int", "var", "long", "short", "byte"] : ["int", "auto", "size_t", "long", "unsigned", "short"];
      var ty = this.peek();
      if (!(ty.type === "id" && types.indexOf(ty.text) !== -1)) {
        throw new GameError(d === "java" ? ERR.java.syntax(ty, "<identifier> expected — declare the counter: for (int i = 0; i < 3; i++)") : ERR.cpp.syntax(ty, "declare the counter: for (int i = 0; i < 3; i++)"));
      }
      this.next();
      var name = this.expect("id");
      this.expect("op", "=");
      var j0 = this.num();
      this.expect("op", ";");
      this.expect("id", name.text);
      var jop = this.next();
      if (!(jop.text === "<" || jop.text === "<=")) throw new GameError(this.E.syntax(jop, "use i < n in the loop condition"));
      var j1 = this.num();
      this.expect("op", ";");
      if (this.is("op", "++")) { this.next(); this.expect("id", name.text); }
      else {
        this.expect("id", name.text);
        if (this.is("op", "++")) this.next();
        else if (this.is("op", "+=")) { this.next(); if (this.num() !== 1) throw new GameError(this.E.syntax(tok, "step must be 1")); }
        else throw new GameError(this.E.syntax(this.peek(), "expected i++"));
      }
      this.expect("op", ")");
      count = j1 - j0 + (jop.text === "<=" ? 1 : 0);
    }
    var body = this.block();
    return { kind: "loop", count: count, body: body, tok: tok };
  };

  // ---- Python: indentation-based
  Parser.prototype.pyProgram = function () {
    var lines = this.pyLines();
    var self = this;
    var pos = { i: 0 };
    function block(minIndent) {
      var out = [];
      var level = null;
      while (pos.i < lines.length) {
        var ln = lines[pos.i];
        if (ln.indent < minIndent) break;
        if (level === null) level = ln.indent;
        if (ln.indent !== level) {
          if (ln.indent > level) throw new GameError("File \"<console>\", line " + ln.toks[0].line + "\n  IndentationError: unexpected indent");
          break;
        }
        pos.i++;
        out = out.concat(self.pyLine(ln, function () {
          var next = lines[pos.i];
          if (!next || next.indent <= ln.indent) throw new GameError(ERR.python.indent(ln.toks[0]));
          return block(next.indent);
        }));
      }
      return out;
    }
    var prog = block(0);
    if (pos.i < lines.length) throw new GameError("File \"<console>\", line " + lines[pos.i].toks[0].line + "\n  IndentationError: unindent does not match any outer indentation level");
    if (lines.length && lines[0].indent > 0 && prog.length === 0) throw new GameError("IndentationError: unexpected indent");
    return prog;
  };
  Parser.prototype.pyLines = function () {
    var lines = [], cur = null;
    for (var k = 0; k < this.t.length; k++) {
      var t = this.t[k];
      if (t.type === "nl" || t.type === "eof") { if (cur) { cur.toks.push({ type: "eof", text: "", line: t.line, col: t.col }); lines.push(cur); cur = null; } continue; }
      if (!cur) cur = { indent: t.indent, toks: [] };
      cur.toks.push(t);
    }
    if (lines.length && lines[0].indent > 0) {
      throw new GameError("File \"<console>\", line " + lines[0].toks[0].line + "\n  IndentationError: unexpected indent");
    }
    return lines;
  };
  Parser.prototype.pyLine = function (ln, indentedBlock) {
    var p = new Parser(ln.toks, this.d);
    if (p.is("id", "for")) {
      var tok = p.next();
      if (!p.is("id")) throw new GameError(ERR.python.syntax(p.peek()));
      p.next();
      p.expect("id", "in");
      if (!p.is("id", "range")) throw new GameError(ERR.python.syntax(p.peek(), "the console's for-loops use range(): for i in range(3):"));
      p.next();
      p.expect("op", "(");
      var a = p.num(), b;
      if (p.is("op", ",")) { p.next(); b = p.num(); } else { b = a; a = 0; }
      p.expect("op", ")");
      if (!p.is("op", ":")) throw new GameError(ERR.python.syntax(p.peek(), "expected ':'"));
      p.next();
      var body;
      if (p.is("eof")) body = indentedBlock();
      else body = p.pySimple();
      return [{ kind: "loop", count: b - a, body: body, tok: tok }];
    }
    if (p.is("id", "while") || p.is("id", "if") || p.is("id", "def")) {
      throw new GameError(ERR.python.syntax(p.peek(), "the game console supports calls and for-loops only"));
    }
    return p.pySimple();
  };
  Parser.prototype.pySimple = function () {
    var out = [];
    for (;;) {
      out.push(this.call());
      if (this.is("op", ";")) { this.next(); if (this.is("eof")) break; continue; }
      if (!this.is("eof")) throw new GameError(ERR.python.syntax(this.peek()));
      break;
    }
    return out;
  };

  // ---------------------------------------------------------------- semantics
  function editDistance(a, b) {
    a = a.toLowerCase(); b = b.toLowerCase();
    var dp = [];
    for (var i = 0; i <= a.length; i++) { dp[i] = [i]; }
    for (var j = 1; j <= b.length; j++) dp[0][j] = j;
    for (i = 1; i <= a.length; i++) {
      for (j = 1; j <= b.length; j++) {
        dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
    }
    return dp[a.length][b.length];
  }
  function closest(name, options) {
    var best = null, bestD = 3;
    options.forEach(function (o) {
      var dd = editDistance(name.replace(/_/g, ""), o.replace(/_/g, ""));
      if (dd < bestD) { bestD = dd; best = o; }
    });
    return best;
  }

  function kindLabel(d, e) {
    var id = d.id;
    switch (e.kind) {
      case "num": return id === "python" ? "int" : id === "java" ? "int" : id === "go" ? e.text + " (untyped int constant)" : id === "rust" ? "integer" : "'int'";
      case "str": return id === "python" ? "str" : id === "java" ? "String" : id === "go" ? e.text + " (untyped string constant)" : id === "rust" ? "`&str`" : "'const char *'";
      case "char": return id === "java" ? "char" : id === "go" ? e.text + " (untyped rune constant)" : id === "rust" ? "`char`" : "'char'";
      case "bool": return id === "python" ? "bool" : id === "go" ? e.text + " (untyped bool constant)" : id === "rust" ? "`bool`" : "boolean";
      default: return e.text;
    }
  }
  function typeName(d, t) {
    var id = d.id;
    if (t === "dir") return id === "python" ? "a direction string" : "Dir";
    if (t === "int") return id === "python" ? "int" : id === "rust" ? "u32" : "int";
    if (t === "str") return id === "python" ? "str" : id === "java" ? "String" : id === "go" ? "string" : id === "rust" ? "&str" : "std::string";
    if (t === "bool") return id === "python" ? "bool" : id === "java" ? "boolean" : "bool";
    if (t === "letter") return id === "python" ? "str" : "char";
    return t;
  }

  function resolveArg(d, E, want, e, mname, globals) {
    var id = d.id;
    // Bare names: Go direction constants, otherwise an undefined variable.
    if (e.kind === "name") {
      if (id === "go") {
        var gd = e.value.toLowerCase();
        if (DIRS.indexOf(gd) !== -1 && e.value === cap(gd)) {
          if (want !== "dir") throw new GameError(E.type(mname, typeName(d, want), e.text + " (constant of type Dir)"));
          return gd;
        }
        if (DIRS.indexOf(gd) !== -1) throw new GameError(E.name(e.value, cap(gd)));
      }
      var asDir = DIR_ALIASES[e.value.toLowerCase()] || e.value.toLowerCase();
      if (DIRS.indexOf(asDir) !== -1) throw new GameError(E.name(e.value, d.dir(asDir)));
      var pool = id === "python" ? ["True", "False"] : ["true", "false"];
      if (id === "go") pool = pool.concat(DIRS.map(cap));
      throw new GameError(E.name(e.value, closest(e.value, pool)));
    }
    if (e.kind === "path") {
      var okSep = id === "java" ? "." : id === "rust" || id === "cpp" ? "::" : null;
      var dirName = e.right.toLowerCase();
      if (e.left === "Dir" && okSep === e.sep && DIRS.indexOf(dirName) !== -1) {
        var proper = id === "java" ? e.right === e.right.toUpperCase() : e.right === cap(dirName);
        if (!proper) {
          var fix = d.dir(dirName);
          throw new GameError(id === "java" ? E.name(e.text, fix) : id === "rust" ? "error[E0599]: no variant named `" + e.right + "` found for enum `Dir`\n  help: there is a variant with a similar name: `" + cap(dirName) + "`" : E.name(e.text, fix));
        }
        if (want !== "dir") throw new GameError(E.type(mname, typeName(d, want), "Dir"));
        return dirName;
      }
      if (e.left === "Dir" && DIRS.indexOf(dirName) !== -1) {
        throw new GameError(E.syntax(e.tok, (id === "java" ? "use Dir." : id === "go" ? "Go constants are plain names, e.g. " : "use Dir::") + (id === "go" ? cap(dirName) : "") + (id === "java" ? dirName.toUpperCase() : id === "go" ? "" : cap(dirName))));
      }
      throw new GameError(E.name(e.text, null));
    }
    switch (want) {
      case "dir":
        if (id === "python") {
          if (e.kind !== "str") throw new GameError(E.type(mname, "a direction string", kindLabel(d, e), '"north"'));
          var v = e.value.toLowerCase();
          v = DIR_ALIASES[v] || v;
          if (DIRS.indexOf(v) === -1) throw new GameError(E.value("unknown direction '" + e.value + "' (use north, south, east or west)"));
          return v;
        }
        var guess = e.kind === "str" ? (DIR_ALIASES[String(e.value).toLowerCase()] || String(e.value).toLowerCase()) : "north";
        throw new GameError(E.type(mname, "Dir", kindLabel(d, e), d.dir(DIRS.indexOf(guess) !== -1 ? guess : "north")));
      case "int":
        if (e.kind !== "num") throw new GameError(E.type(mname, typeName(d, "int"), kindLabel(d, e)));
        return e.value;
      case "str":
        if (e.kind !== "str") throw new GameError(E.type(mname, typeName(d, "str"), kindLabel(d, e), e.kind === "char" ? '"' + e.value + '"' : null));
        return e.value;
      case "bool":
        if (e.kind !== "bool") throw new GameError(E.type(mname, typeName(d, "bool"), kindLabel(d, e), d.bool(true)));
        return e.value;
      case "letter":
        if (e.kind === "num") return e.value;
        if (e.kind === "char" || e.kind === "str") return String(e.value).trim().toUpperCase();
        throw new GameError(E.type(mname, typeName(d, "letter"), kindLabel(d, e), d.letter("B")));
      default:
        return e.value;
    }
  }

  function check(d, schema, stmts, out) {
    var E = ERR[d.id];
    stmts.forEach(function (s) {
      if (s.kind === "loop") {
        if (s.count < 0 || s.count > MAX_LOOP) throw new GameError(E.value("loop count " + s.count + " is out of range (0–" + MAX_LOOP + ")"));
        for (var k = 0; k < s.count; k++) {
          check(d, schema, s.body, out);
          if (out.length > MAX_COMMANDS) throw new GameError(E.tooMany());
        }
        if (s.count === 0) check(d, schema, s.body, []); // still type-check the body
        return;
      }
      var objName = s.obj, canonical = null, objSpec = null, mname;
      if (!objName) {
        var g = schema.globals || {};
        var match = null;
        Object.keys(g).forEach(function (k) { if (sameName(d, methodName(d, k), s.name) || (d.id === "go" && k === s.name)) match = k; });
        if (!match) {
          var opts = Object.keys(g).map(function (k) { return methodName(d, k); }).concat(Object.keys(schema.objects));
          throw new GameError(E.name(s.name, closest(s.name, opts)));
        }
        objName = g[match][0];
        canonical = g[match][1];
        objSpec = schema.objects[objName];
      } else {
        objSpec = schema.objects[objName];
        if (!objSpec) {
          var exact = Object.keys(schema.objects).filter(function (o) { return o.toLowerCase() === objName.toLowerCase(); })[0];
          if (exact && d.ci) { objName = exact; objSpec = schema.objects[exact]; }
          else {
            var shown = d.id === "powershell" ? "$" + objName : objName;
            var sugg = exact || closest(objName, Object.keys(schema.objects));
            throw new GameError(E.name(shown, sugg && d.id === "powershell" ? "$" + sugg : sugg));
          }
        }
        var names = Object.keys(objSpec.methods);
        names.forEach(function (m) { if (sameName(d, methodName(d, m), s.name)) canonical = m; });
        if (!canonical) {
          var sameWord = names.filter(function (m) {
            var flat = s.name.replace(/_/g, "").toLowerCase();
            return methodName(d, m).replace(/_/g, "").toLowerCase() === flat || m.replace(/_/g, "") === flat;
          })[0];
          var sug = sameWord ? methodName(d, sameWord) : closest(s.name, names.map(function (m) { return methodName(d, m); }));
          if (d.id === "rust" && s.name === "move" && objSpec.methods.move) {
            throw new GameError("error: expected identifier, found keyword `move`\n  help: `move` is a Rust keyword — the method is called `move_to`: " + objName + ".move_to(Dir::North, 1);");
          }
          throw new GameError(E.method(objSpec.type, s.name, sug, objName));
        }
      }
      var spec = objSpec.methods[canonical];
      mname = methodName(d, canonical);
      var want = spec.args || [];
      var required = want.filter(function (a) { return a.slice(-1) !== "?"; }).length;
      if (s.args.length < required || s.args.length > want.length) {
        throw new GameError(E.count(d.label ? d.label(objName, mname) : (objName ? objName + "." : "") + mname, required, want.length, s.args.length));
      }
      var args = s.args.map(function (e, idx) {
        var w = want[idx].replace("?", "");
        return d.id === "bash" ? resolveBash(d, E, w, e, d.label(objName, mname))
          : d.id === "powershell" ? resolvePs(d, E, w, e, mname)
          : d.id === "sql" || d.id === "kql" ? resolveQuery(d, E, w, e, d.label(objName, mname))
          : d.id === "yaml" ? resolveYaml(d, E, w, e, d.label(objName, mname))
          : resolveArg(d, E, w, e, mname);
      });
      out.push({ obj: objName, method: canonical, args: args });
    });
    return out;
  }

  // ---------------------------------------------------------------- Bash
  // Words, quotes, ; and newlines, comments, plus three counted loop forms:
  //   for i in {1..3}; do …; done   for i in $(seq 3); do …; done   for ((i=0; i<3; i++)); do …; done
  function bashScan(src) {
    var toks = [], i = 0, line = 1, col = 1, n = src.length;
    function push(t) { t.line = t.line || line; t.col = t.col || col; toks.push(t); }
    while (i < n) {
      var ch = src[i];
      if (ch === "\n" || ch === ";") { push({ type: "sep", text: ch === ";" ? ";" : "newline" }); if (ch === "\n") { line++; col = 1; } else col++; i++; continue; }
      if (ch === " " || ch === "\t" || ch === "\r") { i++; col++; continue; }
      if (ch === "\\" && src[i + 1] === "\n") { i += 2; line++; col = 1; continue; }
      if (ch === "#") { while (i < n && src[i] !== "\n") i++; continue; }
      if (ch === "(" && src[i + 1] === "(") {
        var close = src.indexOf("))", i);
        if (close === -1) throw new GameError(ERR.bash.syntax({ line: line, text: "((" }, "close the arithmetic loop with ))"));
        push({ type: "arith", text: src.slice(i, close + 2), line: line, col: col });
        col += close + 2 - i; i = close + 2; continue;
      }
      if ("|&<>()".indexOf(ch) !== -1) { push({ type: "op", text: ch, line: line, col: col }); i++; col++; continue; }
      // a word: unquoted chars, "double", 'single' and $(…) pieces glued together
      var start = i, val = "", quoted = false, sc = col;
      while (i < n && !/[\s;|&<>()]/.test(src[i])) {
        var c = src[i];
        if (c === '"' || c === "'") {
          var e = src.indexOf(c, i + 1);
          if (e === -1) throw new GameError("bash: line " + line + ": unexpected EOF while looking for matching `" + c + "'");
          val += src.slice(i + 1, e); quoted = true; i = e + 1; continue;
        }
        if (c === "$" && src[i + 1] === "(") {
          var depth = 0, k = i + 1;
          for (; k < n; k++) { if (src[k] === "(") depth++; else if (src[k] === ")" && --depth === 0) break; }
          if (k >= n) throw new GameError("bash: line " + line + ": unexpected EOF while looking for matching `)'");
          val += src.slice(i, k + 1); i = k + 1; continue;
        }
        val += c; i++;
      }
      push({ type: "word", value: val, quoted: quoted, text: src.slice(start, i), line: line, col: sc });
      col += i - start;
    }
    push({ type: "eof", text: "newline" });
    return toks;
  }

  function bashParse(src, schema) {
    var t = bashScan(src), p = 0, E = ERR.bash;
    function peek() { return t[p]; }
    function isWord(v) { return t[p].type === "word" && !t[p].quoted && (v === undefined || t[p].value === v); }
    function skipSep() { while (t[p].type === "sep") p++; }
    function stmts(stop) {
      var out = [];
      for (;;) {
        skipSep();
        var k = peek();
        if (k.type === "eof") { if (stop) throw new GameError("bash: line " + k.line + ": syntax error: unexpected end of file (missing `" + stop + "')"); break; }
        if (stop && isWord(stop)) break;
        if (isWord("done") || isWord("do")) throw new GameError(E.syntax(k));
        if (isWord("while") || isWord("if") || isWord("until") || isWord("function")) throw new GameError(E.syntax(k, "the game console supports commands and counted for-loops only"));
        out.push(isWord("for") ? loop() : command());
      }
      return out;
    }
    function loop() {
      var tok = t[p++], count;
      if (peek().type === "arith") {
        var a = peek(), m = /^\(\(\s*([A-Za-z_]\w*)\s*=\s*(\d+)\s*;\s*\1\s*(<=?)\s*(\d+)\s*;\s*(?:\1\s*\+\+|\+\+\s*\1|\1\s*\+=\s*1|\1\s*=\s*\1\s*\+\s*1)\s*\)\)$/.exec(a.text);
        if (!m) throw new GameError(E.syntax(a, "write it as for ((i=0; i<3; i++))"));
        count = parseInt(m[4], 10) - parseInt(m[2], 10) + (m[3] === "<=" ? 1 : 0);
        p++;
      } else {
        if (!(peek().type === "word" && /^[A-Za-z_]\w*$/.test(peek().value))) throw new GameError(E.syntax(peek(), "for needs a variable: for i in {1..3}; do …; done"));
        p++;
        if (!isWord("in")) throw new GameError(E.syntax(peek(), "expected `in`: for i in {1..3}"));
        p++;
        var items = [];
        while (peek().type === "word") items.push(t[p++]);
        if (!items.length) throw new GameError(E.syntax(peek(), "give the loop something to iterate: {1..3} or $(seq 3)"));
        var w0 = items[0].value, r;
        if (items.length === 1 && (r = /^\{(-?\d+)\.\.(-?\d+)\}$/.exec(w0))) count = Math.abs(parseInt(r[2], 10) - parseInt(r[1], 10)) + 1;
        else if (items.length === 1 && (r = /^\$\(\s*seq\s+(\d+)(?:\s+(\d+))?\s*\)$/.exec(w0))) count = r[2] ? parseInt(r[2], 10) - parseInt(r[1], 10) + 1 : parseInt(r[1], 10);
        else if (items.length === 1 && /^\{.*\}$/.test(w0)) throw new GameError("bash: " + w0 + ": brace ranges look like {1..3}");
        else count = items.length;
      }
      skipSep();
      if (!isWord("do")) throw new GameError(E.syntax(peek(), "expected `do` — for i in {1..3}; do hero attack; done"));
      p++;
      var body = stmts("done");
      p++; // done
      var after = peek();
      if (after.type !== "sep" && after.type !== "eof") throw new GameError(E.syntax(after));
      return { kind: "loop", count: count, body: body, tok: tok };
    }
    function command() {
      var words = [];
      while (peek().type === "word") words.push(t[p++]);
      var nx = peek();
      if (nx.type === "op" || nx.type === "arith") {
        var prev = words[words.length - 1];
        var hint = prev && /\./.test(prev.value) ? "Bash calls commands with spaces, not dots or parentheses: " + prev.value.split(".").join(" ") + " …" : null;
        throw new GameError(E.syntax({ line: nx.line, text: nx.text.charAt(0) }, hint));
      }
      var first = words[0];
      if (/\./.test(first.value) && !first.quoted) {
        var parts = first.value.split(".");
        if (schema.objects[parts[0]]) throw new GameError("bash: " + first.value + ": command not found\n  hint: use spaces: " + parts.join(" ") + (words.length > 1 ? " " + words.slice(1).map(function (w) { return w.text; }).join(" ") : ""));
      }
      var exprs = function (ws) { return ws.map(function (w) { return { kind: "word", value: w.value, quoted: w.quoted, text: w.text, tok: w }; }); };
      if (schema.objects[first.value]) {
        if (words.length < 2) {
          var ms = Object.keys(schema.objects[first.value].methods);
          throw new GameError("bash: " + first.value + ": missing subcommand — try: " + first.value + " " + ms.slice(0, 4).join(" | "));
        }
        return { kind: "call", obj: first.value, name: words[1].value, args: exprs(words.slice(2)), tok: words[1] };
      }
      return { kind: "call", obj: null, name: first.value, args: exprs(words.slice(1)), tok: first };
    }
    var prog = stmts(null);
    return prog;
  }

  function resolveBash(d, E, want, e, label) {
    var v = String(e.value);
    switch (want) {
      case "dir":
        var dv = DIR_ALIASES[v.toLowerCase()] || v.toLowerCase();
        if (DIRS.indexOf(dv) === -1) throw new GameError(E.type(label, "direction", v, "north, south, east or west"));
        return dv;
      case "int":
        if (!/^-?\d+$/.test(v)) throw new GameError(E.type(label, "number", v));
        return parseInt(v, 10);
      case "bool":
        if (v !== "true" && v !== "false") throw new GameError(E.type(label, "boolean", v, "true or false"));
        return v === "true";
      case "letter":
        if (/^\d+$/.test(v)) return parseInt(v, 10);
        return v.trim().toUpperCase();
      default:
        return v;
    }
  }

  // ---------------------------------------------------------------- PowerShell
  function psParse(src, d) {
    var P = new Parser(tokenize(src, d), d), E = ERR.powershell;
    function kw(word, o) { var k = P.peek(o); return k.type === "id" && !k.dollar && k.text.toLowerCase() === word; }
    function varTok() {
      var k = P.peek();
      if (!(k.type === "id" && k.dollar)) throw new GameError(E.syntax(k, "Expected a variable such as $i."));
      return P.next();
    }
    function sameVar(v) {
      var k = varTok();
      if (k.value.toLowerCase() !== v.value.toLowerCase()) throw new GameError(E.syntax(k, "Use the same loop variable ($" + v.value + ")."));
    }
    function num() {
      var k = P.peek();
      if (k.type !== "num") throw new GameError(E.syntax(k, "Loop bounds must be numbers."));
      return P.next().value;
    }
    function end() {
      if (P.is("op", ";")) { P.next(); return; }
      if (P.is("nl") || P.is("eof") || P.is("op", "}")) return;
      throw new GameError(E.syntax(P.peek()));
    }
    function block() {
      P.skipNl();
      if (!P.is("op", "{")) throw new GameError(E.syntax(P.peek(), "Missing opening '{' of the loop body."));
      P.next();
      var body = stmts(true);
      P.skipNl();
      if (!P.is("op", "}")) throw new GameError(E.syntax(P.peek(), "Missing closing '}' in statement block."));
      P.next();
      return body;
    }
    function range() {
      var a = num();
      if (!P.is("op", "..")) throw new GameError(E.syntax(P.peek(), "Write a range like 1..3."));
      P.next();
      var b = num();
      return Math.abs(b - a) + 1;
    }
    function stmts(inBlock) {
      var out = [];
      for (;;) {
        P.skipNl();
        while (P.is("op", ";")) { P.next(); P.skipNl(); }
        if (P.is("eof")) { if (inBlock) throw new GameError(E.syntax(P.peek(), "Missing closing '}' in statement block.")); break; }
        if (P.is("op", "}")) { if (!inBlock) throw new GameError(E.syntax(P.peek())); break; }
        out.push(stmt());
        end();
      }
      return out;
    }
    function stmt() {
      var tok = P.peek();
      if (kw("for")) {
        P.next(); P.expect("op", "(", "Missing '(' after 'for'.");
        var v = varTok(); P.expect("op", "=", "Missing '=' in the for initializer.");
        var a = num(); P.expect("op", ";", "Missing ';' in the for statement.");
        sameVar(v);
        if (!P.is("op", "-")) throw new GameError(E.syntax(P.peek(), "PowerShell compares with -lt / -le, not < or <=."));
        P.next();
        var cmp = P.peek();
        if (!(cmp.type === "id" && /^(lt|le)$/i.test(cmp.text))) throw new GameError(E.syntax(cmp, "Use -lt or -le in the loop condition."));
        P.next();
        var b = num(); P.expect("op", ";", "Missing ';' in the for statement.");
        sameVar(v);
        if (P.is("op", "++")) P.next();
        else if (P.is("op", "+=")) { P.next(); if (num() !== 1) throw new GameError(E.syntax(tok, "The step must be 1.")); }
        else throw new GameError(E.syntax(P.peek(), "Expected $" + v.value + "++."));
        P.expect("op", ")", "Missing closing ')' after the for statement.");
        return { kind: "loop", count: b - a + (/^le$/i.test(cmp.text) ? 1 : 0), body: block(), tok: tok };
      }
      if (kw("foreach")) {
        P.next(); P.expect("op", "(", "Missing '(' after 'foreach'.");
        varTok();
        if (!kw("in")) throw new GameError(E.syntax(P.peek(), "Missing 'in' in the foreach statement."));
        P.next();
        var cnt = range();
        P.expect("op", ")", "Missing closing ')'.");
        return { kind: "loop", count: cnt, body: block(), tok: tok };
      }
      if (P.is("num")) {
        var c2 = range();
        if (!P.is("op", "|")) throw new GameError(E.syntax(P.peek(), "Pipe the range into ForEach-Object: 1..3 | ForEach-Object { … }"));
        P.next();
        if (P.is("op", "%")) P.next();
        else if (kw("foreach") && P.is("op", "-", 1) && P.peek(2).type === "id" && P.peek(2).text.toLowerCase() === "object") { P.next(); P.next(); P.next(); }
        else throw new GameError(E.syntax(P.peek(), "Expected ForEach-Object (or %)."));
        return { kind: "loop", count: c2, body: block(), tok: tok };
      }
      if (kw("while") || kw("if") || kw("do") || kw("function")) throw new GameError(E.syntax(tok, "The game console supports method calls and counted loops only."));
      return call();
    }
    function call() {
      var first = P.peek();
      if (first.type !== "id") throw new GameError(E.syntax(first));
      P.next();
      if (!first.dollar) {
        if (P.is("op", ".")) throw new GameError(E.name(first.text + "." + (P.peek(1).text || ""), "variables start with $: $" + first.text + "." + (P.peek(1).text || "") + "(…)"));
        // a bare command (global), e.g. help — parentheses optional
        var gargs = [];
        if (P.is("op", "(")) gargs = argList();
        return { kind: "call", obj: null, name: first.text, args: gargs, tok: first };
      }
      if (!P.is("op", ".")) {
        throw new GameError(E.syntax(P.peek().type === "eof" || P.peek().type === "nl" ? first : P.peek(), "Call a method with a dot and parentheses: $" + first.value + ".Method()"));
      }
      P.next();
      var m = P.peek();
      if (m.type !== "id" || m.dollar) throw new GameError(E.syntax(m, "Missing property name after reference operator."));
      P.next();
      if (!P.is("op", "(")) {
        throw new GameError("OverloadDefinitions: " + m.text + " is a method — call it with parentheses: $" + first.value + "." + m.text + "()");
      }
      return { kind: "call", obj: first.value, name: m.text, args: argList(), tok: m };
    }
    function argList() {
      P.next();
      var args = [];
      P.skipNl();
      if (!P.is("op", ")")) {
        for (;;) {
          args.push(arg());
          P.skipNl();
          if (P.is("op", ",")) { P.next(); P.skipNl(); continue; }
          break;
        }
      }
      if (!P.is("op", ")")) throw new GameError(E.syntax(P.peek(), P.peek().type === "id" || P.peek().type === "str" ? "Missing ',' between arguments." : "Missing closing ')' in method call."));
      P.next();
      return args;
    }
    function arg() {
      var k = P.next();
      if (k.type === "op" && k.text === "-" && P.is("num")) { var nt = P.next(); return { kind: "num", value: -nt.value, text: "-" + nt.text, tok: k }; }
      if (k.type === "num") return { kind: "num", value: k.value, text: k.text, tok: k };
      if (k.type === "str") return { kind: "str", value: k.value, text: k.text, tok: k };
      if (k.type === "id" && k.dollar) {
        if (/^(true|false)$/i.test(k.value)) return { kind: "bool", value: k.value.toLowerCase() === "true", text: k.text, tok: k };
        throw new GameError(E.name(k.text, closest(k.text, ["$true", "$false"])));
      }
      if (k.type === "op" && k.text === "[" && P.is("id") && P.peek().text.toLowerCase() === "dir") {
        P.next();
        P.expect("op", "]", "Missing ']' after the type name.");
        P.expect("op", "::", "Use [Dir]::North for enum values.");
        var r = P.next();
        return { kind: "path", sep: "::", left: "Dir", right: r.text, text: "[Dir]::" + r.text, tok: k };
      }
      if (k.type === "id") throw new GameError(E.syntax(k, "Unexpected token '" + k.text + "' — strings need quotes: \"" + k.text + "\""));
      throw new GameError(E.syntax(k));
    }
    var prog = stmts(false);
    return prog;
  }

  function resolvePs(d, E, want, e, mname) {
    function lbl(x) { return x.kind === "str" ? '"' + x.value + '"' : x.text; }
    switch (want) {
      case "dir":
        var raw = e.kind === "str" ? e.value : e.kind === "path" ? e.right : null;
        if (raw === null) throw new GameError(E.type(mname, "Dir", lbl(e), '"North"'));
        var dv = DIR_ALIASES[raw.toLowerCase()] || raw.toLowerCase();
        if (DIRS.indexOf(dv) === -1) throw new GameError(E.value('Cannot convert value "' + raw + '" to type "Dir". Valid values: North, South, East, West.'));
        return dv;
      case "int":
        if (e.kind === "num") return e.value;
        if (e.kind === "str" && /^-?\d+$/.test(e.value)) return parseInt(e.value, 10); // PowerShell converts numeric strings
        throw new GameError(E.type(mname, "int", lbl(e)));
      case "bool":
        if (e.kind !== "bool") throw new GameError(E.type(mname, "bool", lbl(e), "$true or $false"));
        return e.value;
      case "letter":
        if (e.kind === "num") return e.value;
        if (e.kind === "str") return String(e.value).trim().toUpperCase();
        throw new GameError(E.type(mname, "char", lbl(e), "'B'"));
      case "str":
        if (e.kind === "str") return e.value;
        if (e.kind === "num") return String(e.value);
        throw new GameError(E.type(mname, "string", lbl(e)));
      default:
        return e.value;
    }
  }

  // ---------------------------------------------------------------- SQL
  function sqlParse(src, d) {
    var P = new Parser(tokenize(src, d), d), E = ERR.sql;
    function kw(w, o) { var k = P.peek(o); return k.type === "id" && k.text.toLowerCase() === w; }
    function skip() { while (P.is("nl")) P.next(); }
    function name() {
      skip();
      var k = P.peek();
      if (k.type === "qid") return P.next().value;
      if (k.type !== "id") throw new GameError(E.syntax(k));
      return P.next().text.toLowerCase();
    }
    function args() {
      skip();
      if (!P.is("op", "(")) throw new GameError(E.syntax(P.peek(), "procedures are called with parentheses, e.g. CALL hero.attack();"));
      P.next(); skip();
      var out = [];
      if (!P.is("op", ")")) {
        for (;;) {
          skip();
          var k = P.next();
          if (k.type === "op" && k.text === "-" && P.is("num")) { var nt = P.next(); out.push({ kind: "num", value: -nt.value, text: "-" + nt.text, tok: k }); }
          else if (k.type === "num") out.push({ kind: "num", value: k.value, text: k.text, tok: k });
          else if (k.type === "str") out.push({ kind: "str", value: k.value, text: k.text, tok: k });
          else if (k.type === "id" && /^(true|false)$/i.test(k.text)) out.push({ kind: "bool", value: k.text.toLowerCase() === "true", text: k.text, tok: k });
          else if (k.type === "qid" || k.type === "id") throw new GameError('ERROR:  column "' + (k.type === "qid" ? k.value : k.text.toLowerCase()) + '" does not exist\nHINT:  String literals use single quotes: \'' + (k.value || k.text) + "'");
          else throw new GameError(E.syntax(k));
          skip();
          if (P.is("op", ",")) { P.next(); continue; }
          break;
        }
      }
      skip();
      if (!P.is("op", ")")) throw new GameError(E.syntax(P.peek()));
      P.next();
      return out;
    }
    function target() {
      var first = P.peek(), a = name(), obj = null, m = a;
      if (P.is("op", ".")) { P.next(); obj = a; m = name(); }
      return { kind: "call", obj: obj, name: m, args: args(), tok: first };
    }
    var out = [];
    for (;;) {
      skip();
      while (P.is("op", ";")) { P.next(); skip(); }
      if (P.is("eof")) break;
      var tok = P.peek(), stmt;
      if (kw("call") || kw("exec") || kw("execute")) {
        if (!kw("call")) throw new GameError(E.syntax(tok, "this database uses CALL: CALL hero.attack();"));
        P.next(); stmt = target();
      } else if (kw("select")) {
        P.next(); var c = target(); skip();
        if (kw("from")) {
          P.next(); skip();
          if (!kw("generate_series")) throw new GameError('ERROR:  relation "' + (P.peek().text || "") + '" does not exist\nHINT:  Repeat with FROM generate_series(1, 3)');
          P.next(); skip(); P.expect("op", "(", "generate_series(1, 3)"); skip();
          var a = P.num(); skip(); P.expect("op", ",", "generate_series needs a start and an end: generate_series(1, 3)"); skip();
          var b = P.num(); skip(); P.expect("op", ")");
          stmt = { kind: "loop", count: b - a + 1, body: [c], tok: tok };
        } else stmt = c;
      } else if (kw("help") || kw("\\?")) {
        P.next(); stmt = { kind: "call", obj: null, name: "help", args: [], tok: tok };
      } else if (kw("update") || kw("insert") || kw("delete") || kw("drop")) {
        throw new GameError("ERROR:  permission denied — game state changes through procedures: CALL hero.attack();");
      } else {
        throw new GameError(E.syntax(tok, "start with CALL (or SELECT … FROM generate_series to repeat)"));
      }
      skip();
      if (P.is("op", ";")) { P.next(); }
      else if (!P.is("eof") || stmt.kind) {
        if (!P.is("eof")) throw new GameError(E.syntax(P.peek()));
        if (!(stmt.kind === "call" && stmt.name === "help" && !stmt.obj)) throw new GameError(E.semi());
      }
      out.push(stmt);
    }
    return out;
  }

  // ---------------------------------------------------------------- KQL
  function kqlParse(src, d) {
    var P = new Parser(tokenize(src, d), d), E = ERR.kql;
    function nlThenPipe() {
      var j = P.i;
      while (P.t[j] && P.t[j].type === "nl") j++;
      return P.t[j] && P.t[j].type === "op" && P.t[j].text === "|" ? j : -1;
    }
    function args() {
      if (!P.is("op", "(")) throw new GameError(E.syntax(P.peek(), "Functions need parentheses, e.g. invoke attack()"));
      P.next();
      var out = [];
      if (!P.is("op", ")")) {
        for (;;) {
          var k = P.next();
          if (k.type === "op" && k.text === "-" && P.is("num")) { var nt = P.next(); out.push({ kind: "num", value: -nt.value, text: "-" + nt.text, tok: k }); }
          else if (k.type === "num") out.push({ kind: "num", value: k.value, text: k.text, tok: k });
          else if (k.type === "str") out.push({ kind: "str", value: k.value, text: k.text, tok: k });
          else if (k.type === "id" && (k.text === "true" || k.text === "false")) out.push({ kind: "bool", value: k.text === "true", text: k.text, tok: k });
          else if (k.type === "id") throw new GameError(E.name(k.text, null) + " String literals need quotes: \"" + k.text + "\"");
          else throw new GameError(E.syntax(k));
          if (P.is("op", ",")) { P.next(); continue; }
          break;
        }
      }
      P.expect("op", ")");
      return out;
    }
    function invokes(objName) {
      var calls = [];
      for (;;) {
        var j = nlThenPipe();
        if (j === -1) break;
        P.i = j + 1;
        var k = P.peek();
        if (!(k.type === "id" && k.text === "invoke")) {
          if (k.type === "id") throw new GameError("Semantic error: '" + k.text + "' is not a recognized query operator here — call game functions with invoke: " + (objName || "hero") + " | invoke " + k.text + "(…)");
          throw new GameError(E.syntax(k));
        }
        P.next();
        var f = P.expect("id"), o = objName, m = f.text;
        if (P.is("op", ".")) { P.next(); o = f.text; m = P.expect("id").text; }
        else if (!objName) throw new GameError(E.syntax(f, "Inside a range loop, name the table too: invoke hero." + f.text + "()"));
        calls.push({ kind: "call", obj: o, name: m, args: args(), tok: f });
      }
      return calls;
    }
    var out = [];
    for (;;) {
      P.skipNl();
      while (P.is("op", ";")) { P.next(); P.skipNl(); }
      if (P.is("eof")) break;
      var tok = P.peek();
      if (tok.type !== "id") throw new GameError(E.syntax(tok));
      if (tok.text === "range") {
        P.next(); P.expect("id");
        P.expect("id", "from", "range i from 1 to 3 step 1");
        var a = P.num(); P.expect("id", "to", "range i from 1 to 3 step 1"); var b = P.num(), step = 1;
        if (P.is("id", "step")) { P.next(); step = P.num(); }
        else throw new GameError(E.syntax(P.peek(), "range needs a step: range i from 1 to " + b + " step 1"));
        if (step <= 0) throw new GameError(E.value("step must be positive"));
        var body = invokes(null);
        if (!body.length) throw new GameError(E.syntax(P.peek(), "Pipe the range into invoke: range i from 1 to 3 step 1 | invoke hero.attack()"));
        out.push({ kind: "loop", count: Math.floor((b - a) / step) + 1, body: body, tok: tok });
      } else if (tok.text === "print") {
        P.next(); var g = P.expect("id");
        out.push({ kind: "call", obj: null, name: g.text, args: P.is("op", "(") ? args() : [], tok: g });
      } else {
        P.next();
        if (P.is("op", ".")) throw new GameError(E.syntax(P.peek(), "Pipe the table into invoke: " + tok.text + " | invoke " + (P.peek(1).text || "attack") + "(…)"));
        if (P.is("op", "(") ) { out.push({ kind: "call", obj: null, name: tok.text, args: args(), tok: tok }); }
        else {
          var cs = invokes(tok.text);
          if (!cs.length) {
            if (P.is("nl") || P.is("eof") || P.is("op", ";")) out.push({ kind: "call", obj: null, name: tok.text, args: [], tok: tok });
            else throw new GameError(E.syntax(P.peek()));
          } else out = out.concat(cs);
        }
      }
      if (!(P.is("nl") || P.is("eof") || P.is("op", ";"))) throw new GameError(E.syntax(P.peek()));
    }
    return out;
  }

  function resolveQuery(d, E, want, e, label) {
    function shown(x) { return x.kind === "str" ? d.str(x.value) : x.text; }
    switch (want) {
      case "dir":
        if (e.kind !== "str") throw new GameError(E.type(label, d.id === "sql" ? "direction" : "string", shown(e), d.dir("north")));
        var dv = DIR_ALIASES[e.value.toLowerCase()] || e.value.toLowerCase();
        if (DIRS.indexOf(dv) === -1) throw new GameError(E.value("unknown direction " + shown(e) + " (north, south, east or west)"));
        return dv;
      case "int":
        if (e.kind !== "num") throw new GameError(E.type(label, d.id === "sql" ? "integer" : "int", shown(e)));
        return e.value;
      case "bool":
        if (e.kind !== "bool") throw new GameError(E.type(label, d.id === "sql" ? "boolean" : "bool", shown(e), d.bool(true)));
        return e.value;
      case "letter":
        if (e.kind === "num") return e.value;
        if (e.kind === "str") return String(e.value).trim().toUpperCase();
        throw new GameError(E.type(label, "string", shown(e), d.letter("B")));
      case "str":
        if (e.kind !== "str") throw new GameError(E.type(label, d.id === "sql" ? "text" : "string", shown(e), d.str(String(e.value))));
        return e.value;
      default:
        return e.value;
    }
  }

  // ---------------------------------------------------------------- YAML
  // A small block/flow YAML reader. Values: { y: "seq", items } | { y: "map", pairs: [[key, value]] } | scalar
  // scalar: { y: "s", value, quoted, line }.
  function yamlParse(src) {
    var E = ERR.yaml;
    var raw = src.replace(/\r/g, "").split("\n"), lines = [];
    raw.forEach(function (text, idx) {
      var ln = idx + 1;
      var lead = /^[ \t]*/.exec(text)[0];
      if (lead.indexOf("\t") !== -1 && text.trim()) throw new GameError(E.syntax({ line: ln }, "found character that cannot start any token (tabs can't indent YAML — use spaces)"));
      var body = stripComment(text.slice(lead.length), ln);
      if (!body.trim()) return;
      if (body.trim() === "---" || body.trim() === "...") return;
      lines.push({ indent: lead.length, text: body.replace(/\s+$/, ""), line: ln });
    });
    function stripComment(t, ln) {
      var q = null, depth = 0;
      for (var i = 0; i < t.length; i++) {
        var c = t[i];
        if (q) { if (c === q) q = null; continue; }
        if (c === '"' || c === "'") { if (i === 0 || /[\s\[{,:]/.test(t[i - 1])) q = c; continue; }
        if (c === "#" && (i === 0 || /\s/.test(t[i - 1]))) return t.slice(0, i);
      }
      if (q) throw new GameError(E.syntax({ line: ln }, "found unexpected end of stream (unclosed " + q + ")"));
      return t;
    }
    var pos = 0;
    function splitKey(t, ln) {
      // key: value — the first ': ' (or trailing ':') outside quotes and brackets
      var q = null, depth = 0;
      for (var i = 0; i < t.length; i++) {
        var c = t[i];
        if (q) { if (c === q) q = null; continue; }
        if (c === '"' || c === "'") { q = c; continue; }
        if (c === "[" || c === "{") depth++;
        else if (c === "]" || c === "}") depth--;
        else if (c === ":" && depth === 0 && (i === t.length - 1 || t[i + 1] === " ")) {
          var key = t.slice(0, i).trim();
          if (!key) throw new GameError(E.syntax({ line: ln }, "found an empty key"));
          if (/^["']/.test(key)) key = key.slice(1, -1);
          return [key, t.slice(i + 1).trim()];
        }
      }
      if (/^[\w.]+:\S/.test(t)) throw new GameError(E.syntax({ line: ln }, "mapping values need a space after the colon: " + t.replace(":", ": ")));
      return null;
    }
    function block(indent) {
      var ln = lines[pos];
      if (!ln) return null;
      if (/^-( |$)/.test(ln.text)) return seq(ln.indent);
      if (splitKey(ln.text, ln.line)) return map(ln.indent);
      if (lines.length > pos + 1 && lines[pos + 1].indent >= ln.indent && pos === 0) throw new GameError(E.syntax({ line: lines[pos + 1].line }, "expected a list or a mapping — start each step with '- '"));
      pos++;
      return flow(ln.text, ln.line);
    }
    function seq(indent) {
      var items = [];
      while (pos < lines.length && lines[pos].indent === indent && /^-( |$)/.test(lines[pos].text)) {
        var ln = lines[pos], rest = ln.text.replace(/^-\s*/, "");
        if (!rest) { pos++; items.push(pos < lines.length && lines[pos].indent > indent ? block(lines[pos].indent) : { y: "s", value: null, line: ln.line }); continue; }
        var kv = splitKey(rest, ln.line);
        if (kv) {
          // "- key: value" starts a mapping whose other keys sit at indent + 2
          var inner = indent + (ln.text.length - rest.length);
          lines[pos] = { indent: inner, text: rest, line: ln.line };
          items.push(map(inner));
        } else {
          pos++;
          items.push(flow(rest, ln.line));
        }
      }
      if (pos < lines.length && lines[pos].indent > indent) throw new GameError(E.syntax({ line: lines[pos].line }, "did not find expected '-' indicator (check the indentation)"));
      return { y: "seq", items: items };
    }
    function map(indent) {
      var pairs = [], seen = {};
      while (pos < lines.length && lines[pos].indent === indent) {
        var ln = lines[pos];
        if (/^-( |$)/.test(ln.text)) throw new GameError(E.syntax({ line: ln.line }, "did not find expected key (a list item can't follow a key at the same level here)"));
        var kv = splitKey(ln.text, ln.line);
        if (!kv) throw new GameError(E.syntax({ line: ln.line }, "could not find expected ':'"));
        if (seen[kv[0]]) throw new GameError(E.syntax({ line: ln.line }, "mapping key \"" + kv[0] + "\" already defined — use a list of steps to repeat an action"));
        seen[kv[0]] = true;
        pos++;
        var val;
        if (kv[1] === "" ) {
          if (pos < lines.length && (lines[pos].indent > indent || (lines[pos].indent === indent && /^-( |$)/.test(lines[pos].text)))) val = block(lines[pos].indent);
          else val = { y: "s", value: null, line: ln.line };
        } else val = flow(kv[1], ln.line);
        pairs.push([kv[0], val, ln.line]);
      }
      if (pos < lines.length && lines[pos].indent > indent) throw new GameError(E.syntax({ line: lines[pos].line }, "mapping values are not allowed in this context (check the indentation)"));
      return { y: "map", pairs: pairs };
    }
    function flow(t, ln) {
      var i = 0;
      function ws() { while (i < t.length && t[i] === " ") i++; }
      function val(stop) {
        ws();
        var c = t[i];
        if (c === "[") {
          i++; var items = []; ws();
          if (t[i] === "]") { i++; return { y: "seq", items: items }; }
          for (;;) {
            items.push(val(",]")); ws();
            if (t[i] === ",") { i++; continue; }
            if (t[i] === "]") { i++; break; }
            throw new GameError(E.syntax({ line: ln }, "did not find expected ',' or ']'"));
          }
          return { y: "seq", items: items };
        }
        if (c === "{") {
          i++; var pairs = []; ws();
          if (t[i] === "}") { i++; return { y: "map", pairs: pairs }; }
          for (;;) {
            ws();
            var kstart = i;
            while (i < t.length && !(t[i] === ":" && (t[i + 1] === " " || t[i + 1] === undefined || ",}".indexOf(t[i + 1]) !== -1)) && ",}".indexOf(t[i]) === -1) i++;
            var key = t.slice(kstart, i).trim();
            var v = { y: "s", value: null, line: ln };
            if (t[i] === ":") { i++; v = val(",}"); }
            pairs.push([key, v, ln]); ws();
            if (t[i] === ",") { i++; continue; }
            if (t[i] === "}") { i++; break; }
            throw new GameError(E.syntax({ line: ln }, "did not find expected ',' or '}'"));
          }
          return { y: "map", pairs: pairs };
        }
        if (c === '"' || c === "'") {
          var e = t.indexOf(c, i + 1);
          if (e === -1) throw new GameError(E.syntax({ line: ln }, "found unexpected end of stream"));
          var sv = t.slice(i + 1, e); i = e + 1;
          return { y: "s", value: sv, quoted: true, line: ln };
        }
        var st = i;
        while (i < t.length && (stop || "").indexOf(t[i]) === -1) i++;
        var plain = t.slice(st, i).trim();
        if (!stop && /: /.test(plain)) throw new GameError(E.syntax({ line: ln }, "mapping values are not allowed in this context"));
        return { y: "s", value: plain === "" || plain === "~" || plain === "null" ? null : plain, line: ln };
      }
      var v = val("");
      ws();
      if (i < t.length) throw new GameError(E.syntax({ line: ln }, "did not find expected end of value"));
      return v;
    }
    if (!lines.length) return [];
    var root = block(lines[0].indent);
    if (pos < lines.length) throw new GameError(E.syntax({ line: lines[pos].line }, "did not find expected <document start> (check the indentation)"));
    return steps(root);

    function steps(v) {
      if (!v) return [];
      if (v.y === "seq") return v.items.reduce(function (acc, it) { return acc.concat(steps(it)); }, []);
      if (v.y === "s") {
        if (v.value === null) return [];
        if (v.quoted) throw new GameError(E.syntax({ line: v.line }, "a step is an action name like hero.attack, not a quoted string"));
        return [callOf(v.value, null, v.line)];
      }
      // mapping: a repeat block, or one step per key
      var keys = v.pairs.map(function (p) { return p[0]; });
      if (keys.indexOf("repeat") !== -1) {
        var rep = v.pairs.filter(function (p) { return p[0] === "repeat"; })[0];
        var body = v.pairs.filter(function (p) { return p[0] === "do"; })[0];
        var extra = keys.filter(function (k) { return k !== "repeat" && k !== "do"; });
        if (extra.length) throw new GameError(E.syntax({ line: rep[2] }, "a repeat block only has 'repeat' and 'do' keys (found '" + extra[0] + "')"));
        if (!body) throw new GameError(E.syntax({ line: rep[2] }, "repeat needs a 'do' list: {repeat: 3, do: [hero.attack]}"));
        var rv = rep[1];
        if (!(rv.y === "s" && !rv.quoted && /^\d+$/.test(String(rv.value)))) throw new GameError(E.value("repeat must be a whole number, e.g. repeat: 3"));
        return [{ kind: "loop", count: parseInt(rv.value, 10), body: steps(body[1]), tok: { line: rep[2] } }];
      }
      return v.pairs.map(function (p) { return callOf(p[0], p[1], p[2]); });
    }
    function callOf(key, value, ln) {
      var parts = String(key).split(".");
      if (parts.length > 2 || !parts[parts.length - 1]) throw new GameError(E.syntax({ line: ln }, "write steps as object.action, e.g. hero.attack"));
      var args;
      if (!value || (value.y === "s" && value.value === null)) args = [];
      else if (value.y === "seq") args = value.items;
      else if (value.y === "map") throw new GameError(E.syntax({ line: ln }, key + " takes plain values — " + key + ": [a, b]"));
      else args = [value];
      args = args.map(function (a) {
        if (a.y !== "s") throw new GameError(E.syntax({ line: ln }, "arguments must be plain values"));
        return { kind: "yscalar", value: a.value, quoted: !!a.quoted, text: a.quoted ? '"' + a.value + '"' : String(a.value), tok: { line: ln } };
      });
      return { kind: "call", obj: parts.length === 2 ? parts[0] : null, name: parts[parts.length - 1], args: args, tok: { line: ln } };
    }
  }

  function resolveYaml(d, E, want, e, label) {
    var v = e.value === null ? "null" : String(e.value);
    switch (want) {
      case "dir":
        var dv = DIR_ALIASES[v.toLowerCase()] || v.toLowerCase();
        if (DIRS.indexOf(dv) === -1) throw new GameError(E.type(label, "a direction", v, "north, south, east or west"));
        return dv;
      case "int":
        if (e.quoted || !/^-?\d+$/.test(v)) throw new GameError(E.type(label, "an integer", e.text, e.quoted ? "the number without quotes" : null));
        return parseInt(v, 10);
      case "bool":
        if (!e.quoted && /^(true|false)$/i.test(v)) return v.toLowerCase() === "true";
        if (!e.quoted && /^(yes|no|on|off)$/i.test(v)) throw new GameError(E.type(label, "a boolean", v, "true or false — yes/no/on/off are YAML 1.1 booleans and ambiguous"));
        throw new GameError(E.type(label, "a boolean", e.text, "true or false"));
      case "letter":
        if (!e.quoted && /^\d+$/.test(v)) return parseInt(v, 10);
        return v.trim().toUpperCase();
      default:
        return e.value === null ? "" : v;
    }
  }

  function run(dialectId, source, schema) {
    var d = DIALECTS[dialectId] || DIALECTS.python;
    try {
      var src = String(source || "");
      if (!src.trim()) return { ok: true, commands: [] };
      var ast;
      if (d.id === "bash") ast = bashParse(src, schema);
      else if (d.id === "powershell") ast = psParse(src, d);
      else if (d.id === "sql") ast = sqlParse(src, d);
      else if (d.id === "kql") ast = kqlParse(src, d);
      else if (d.id === "yaml") ast = yamlParse(src);
      else {
        var p = new Parser(tokenize(src, d), d);
        ast = d.id === "python" ? p.pyProgram() : p.braceProgram();
      }
      var cmds = check(d, schema, ast, []);
      return { ok: true, commands: cmds };
    } catch (e) {
      if (e instanceof GameError) return { ok: false, error: e.message };
      throw e;
    }
  }

  // Write a call in a dialect, e.g. format("go", "hero", "move", [{ dir: "north" }, 3])
  function format(dialectId, obj, method, args) {
    var d = DIALECTS[dialectId] || DIALECTS.python;
    var parts = (args || []).map(function (a) {
      if (a && typeof a === "object") {
        if (a.dir) return d.dir(a.dir);
        if (a.letter) return d.letter(a.letter);
        if ("bool" in a) return d.bool(a.bool);
        if ("str" in a) return d.str(a.str);
      }
      if (typeof a === "string") return d.str(a);
      if (typeof a === "boolean") return d.bool(a);
      return String(a);
    });
    if (d.call) return d.call(obj, methodName(d, method), parts);
    return (obj ? obj + "." : "") + methodName(d, method) + "(" + parts.join(", ") + ")" + d.end;
  }
  function loopExample(dialectId, n, bodyCall) {
    var d = DIALECTS[dialectId] || DIALECTS.python;
    return d.loop(n, bodyCall);
  }

  SH.lang = {
    dialect: function (id) { return DIALECTS[id] || DIALECTS.python; },
    run: run,
    format: format,
    loopExample: loopExample,
    methodName: function (dialectId, canon) { return methodName(DIALECTS[dialectId] || DIALECTS.python, canon); },
    DIALECTS: DIALECTS,
  };
})(window);
