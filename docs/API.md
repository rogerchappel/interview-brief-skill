# API

Import the package from Node ESM:

```js
import { createBrief } from 'interview-brief-skill';
```

Primary functions:

- `createBrief(path), renderMarkdown(brief)`

`createBrief(path)` accepts a readable regular Markdown or JSON file. A JSON
file must contain a top-level object with any of `role` (or `job`), `company`,
`candidate` (or `notes`), and `meeting`; missing fields normalize to empty
strings. Every supported field that is present must be a string; arrays,
objects, numbers, booleans, and `null` are invalid. Values are trimmed and
whitespace-only strings normalize to empty strings. A non-empty `job` or
`notes` alias supplies the value when its corresponding primary field is
missing, empty, or whitespace-only. Direct API calls throw an
`InputError` naming a non-string field, or for a missing or unreadable file, a
non-file path, malformed JSON, or a JSON top level that is `null`, an array, or
a primitive. The CLI converts these expected errors into concise stderr
diagnostics with usage guidance and a nonzero exit code, without a Node stack
trace.

`createBrief` uses exact, case-insensitive keyword overlap between the
role/company text and candidate notes. Generic evidence words such as
`experience`, `skills`, and `background` are excluded: they cannot create a
role-connected talking point or suppress the no-overlap risk. This heuristic
does not infer synonyms or semantic similarity.

Role, company, and candidate text is separated into signals at newlines,
semicolons, and sentence periods followed by whitespace or end of input.
Internal periods in dotted identifiers such as `Node.js` are preserved. A
period immediately followed by the next sentence without whitespace is not
treated as a delimiter.

Markdown sections begin at level 1–6 headings named exactly `Role`, `Company`,
`Candidate`, or `Meeting` (case-insensitive). Content before the first
recognized heading is treated as a preamble and ignored, rather than being
attributed to `Role`. An unrecognized heading likewise stops collection until
the next recognized section. Backtick and tilde fenced code blocks are ignored
entirely: heading-like lines and other content inside them are not collected,
while section content before and after a fence remains in its original section.

The API is deterministic and reads local files only. Callers own review and any external sharing of generated output.

## CLI reference

The executable is `node bin/interview-brief.js` (or `interview-brief` after
installation). It accepts one input path and these options:

- `--format markdown|json` selects output format; it may appear before or after
the input path, at most once. The default is `markdown`.
- `--schema` by itself prints the versioned JSON Schema Draft 2020-12 contract
and exits successfully. It cannot be combined with an input path or another
option. This standalone export does not change default CLI output.

There is no `--help` option: invalid options, including `--help`, print an error
and the usage synopsis. Input files must be readable regular files; `.json`
inputs follow the object and field rules described above, and other inputs are
parsed as Markdown. Expected input errors produce concise diagnostics and a
nonzero exit status without a Node stack trace.
