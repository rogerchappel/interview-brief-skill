import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createBrief, renderMarkdown } from '../src/brief.js';
import { InputError, loadInterviewInput } from '../src/parser.js';

test('standalone schema export prints valid schema and exits successfully', () => {
  const result = spawnSync(process.execPath, ['bin/interview-brief.js', '--schema'], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const schema = JSON.parse(result.stdout);
  assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
  assert.equal(schema.title, 'Interview Brief');
});

test('creates grounded interview brief from markdown', () => {
  const brief = createBrief('fixtures/sample-interview.md');
  assert.ok(brief.roleSignals.length >= 3);
  assert.ok(brief.companyThemes.length >= 3);
  assert.equal(brief.assumptions.length, 0);
});

test('BOM-prefixed markdown parses identically to the same input without a BOM', () => {
  const plain = loadInterviewInput('fixtures/sample-interview.md');
  const bom = loadInterviewInput('fixtures/bom-interview.md');

  assert.deepEqual({ ...bom, source: plain.source }, plain);
});

test('renders markdown questions and risks', () => {
  const markdown = renderMarkdown(createBrief('fixtures/sample-interview.json'));
  assert.match(markdown, /## Questions To Ask/);
  assert.match(markdown, /thank-you note/);
});

test('generic shared language is not treated as grounded role overlap', () => {
  const brief = createBrief('fixtures/generic-overlap.json');

  assert.deepEqual(brief.tailoredTalkingPoints, [
    'Use candidate evidence: Retail customer experience',
  ]);
  assert.ok(brief.risks.includes(
    'No strong keyword overlap found between candidate notes and role/company evidence.',
  ));
  assert.doesNotMatch(brief.tailoredTalkingPoints.join('\n'), /experience experience/);
});

test('specific shared skills produce an evidence-backed talking point', () => {
  const brief = createBrief('fixtures/sample-interview.md');

  assert.ok(brief.tailoredTalkingPoints.includes(
    'Connect your local-first experience to the role evidence.',
  ));
  assert.ok(!brief.risks.includes(
    'No strong keyword overlap found between candidate notes and role/company evidence.',
  ));
});

test('colon-style recognized headings preserve inline section evidence', () => {
  const directory = mkdtempSync(join(tmpdir(), 'interview-brief-'));
  const input = join(directory, 'inline-headings.md');
  writeFileSync(input, [
    '## Role: Platform engineer',
    '- Own release automation',
    '## Company: Example Corp',
    '- Developer tooling',
    '## Candidate: Interview notes',
    '- Built release pipelines',
    '## Meeting: Tuesday',
    '- Meet the hiring panel',
  ].join('\n'));

  const brief = createBrief(input);
  assert.deepEqual(brief.roleSignals, ['Platform engineer', 'Own release automation']);
  assert.deepEqual(brief.companyThemes, ['Example Corp', 'Developer tooling']);
  assert.deepEqual(brief.tailoredTalkingPoints, ['Connect your release experience to the role evidence.']);
  assert.deepEqual(brief.followUps.slice(0, 1), ['Confirm meeting context: Tuesday']);
});

test('unknown headings stop evidence collection for recognized sections', () => {
  const brief = createBrief('fixtures/unknown-headings.md');

  assert.deepEqual(brief.roleSignals, ['Platform engineer']);
  assert.deepEqual(brief.companyThemes, ['Developer tools']);
  assert.doesNotMatch(JSON.stringify(brief), /Free lunch|Office trivia/);
});

test('markdown preamble is not attributed to the role section', () => {
  const brief = createBrief('fixtures/preamble-interview.md');

  assert.deepEqual(brief.roleSignals, []);
  assert.deepEqual(brief.companyThemes, ['Example Corp']);
  assert.ok(brief.risks.includes('Role evidence is missing; keep prep generic.'));
  assert.ok(brief.assumptions.includes('role evidence was not provided.'));
  assert.doesNotMatch(JSON.stringify(brief), /Private preparation notes/);
});

test('markdown fenced code does not create headings or evidence', () => {
  const brief = createBrief('fixtures/fenced-interview.md');

  assert.deepEqual(brief.roleSignals, [
    'Platform engineer',
    'Own release automation',
  ]);
  assert.deepEqual(brief.companyThemes, [
    'Developer tooling',
    'Distributed teams',
  ]);
  assert.deepEqual(brief.tailoredTalkingPoints, [
    'Connect your developer experience to the role evidence.',
  ]);
  assert.doesNotMatch(JSON.stringify(brief), /Fabricated fenced/);
});

test('CLI preserves a recognized section after ignoring markdown preamble', () => {
  const output = execFileSync(process.execPath, [
    'bin/interview-brief.js', 'fixtures/preamble-interview.md', '--format', 'json',
  ], { encoding: 'utf8' });
  const brief = JSON.parse(output);

  assert.deepEqual(brief.roleSignals, []);
  assert.deepEqual(brief.companyThemes, ['Example Corp']);
  assert.ok(brief.risks.includes('Role evidence is missing; keep prep generic.'));
  assert.ok(brief.assumptions.includes('role evidence was not provided.'));
});

test('wrapped markdown list items remain complete logical signals', () => {
  const brief = createBrief('fixtures/wrapped-interview.md');

  assert.deepEqual(brief.roleSignals, [
    'Build reliable release automation for users',
    'Lead incident reviews',
  ]);
  assert.deepEqual(brief.companyThemes, [
    'Developer tooling for distributed teams',
  ]);
  assert.deepEqual(brief.tailoredTalkingPoints, [
    'Use candidate evidence: Shipped local-first collaboration features',
  ]);
  assert.equal(
    brief.interviewQuestions[0],
    'What would success look like for Build reliable release automation for users?',
  );
});

test('indented continuation requires two spaces and unrelated indentation starts a new signal', () => {
  const directory = mkdtempSync(join(tmpdir(), 'interview-brief-continuation-'));
  const input = join(directory, 'notes.md');
  writeFileSync(input, [
    '## Role',
    '- Build reliable tools',
    '  for interviewers',
    ' unrelated indented note',
    '    deeply indented note',
    '',
    '  detached paragraph',
  ].join('\n'));

  assert.deepEqual(loadInterviewInput(input).role.split('\n').filter(Boolean), [
    'Build reliable tools for interviewers',
    'unrelated indented note',
    'deeply indented note',
    'detached paragraph',
  ]);
});

test('meeting follow-up normalizes list markers and wrapped text', () => {
  const brief = createBrief('fixtures/wrapped-interview.md');

  assert.ok(brief.followUps.includes(
    'Confirm meeting context: Friday at 10am with the hiring manager',
  ));
  assert.doesNotMatch(brief.followUps.join('\n'), /:\s*[-*]\s/);
});

test('dotted identifiers stay intact while sentence boundaries split signals', () => {
  const brief = createBrief('fixtures/dotted-identifiers.json');

  assert.deepEqual(brief.roleSignals, [
    'Build Node.js services',
    'Improve release automation',
  ]);
  assert.deepEqual(brief.companyThemes, [
    'Uses Node.js across its developer platform',
    'Ships weekly',
  ]);
  assert.deepEqual(brief.tailoredTalkingPoints, [
    'Connect your node experience to the role evidence.',
  ]);
  assert.equal(
    brief.interviewQuestions[0],
    'What would success look like for Build Node.js services?',
  );
});

test('dotted identifiers stay intact in candidate evidence', () => {
  const directory = mkdtempSync(join(tmpdir(), 'interview-brief-dotted-'));
  const input = join(directory, 'candidate.json');
  writeFileSync(input, JSON.stringify({
    role: 'Platform engineer.',
    company: 'Developer tools.',
    candidate: 'Built Node.js APIs. Led reliable releases.',
  }));

  assert.deepEqual(createBrief(input).tailoredTalkingPoints, [
    'Use candidate evidence: Built Node.js APIs',
    'Use candidate evidence: Led reliable releases',
  ]);
});

test('CLI accepts the format option before or after the input', () => {
  for (const args of [
    ['--format', 'json', 'fixtures/sample-interview.md'],
    ['fixtures/sample-interview.md', '--format', 'json'],
  ]) {
    const output = execFileSync(process.execPath, ['bin/interview-brief.js', ...args], {
      encoding: 'utf8',
    });
    assert.doesNotThrow(() => JSON.parse(output));
  }

  const markdown = execFileSync(process.execPath, [
    'bin/interview-brief.js', '--format', 'markdown', 'fixtures/sample-interview.md',
  ], { encoding: 'utf8' });
  assert.match(markdown, /# Interview Brief/);
});

test('CLI preserves dotted identifiers in signals and questions', () => {
  const output = execFileSync(process.execPath, [
    'bin/interview-brief.js', 'fixtures/dotted-identifiers.json', '--format', 'json',
  ], { encoding: 'utf8' });
  const brief = JSON.parse(output);

  assert.deepEqual(brief.roleSignals, [
    'Build Node.js services',
    'Improve release automation',
  ]);
  assert.equal(
    brief.interviewQuestions[0],
    'What would success look like for Build Node.js services?',
  );
});

test('CLI rejects incomplete or unexpected arguments', () => {
  for (const args of [
    ['fixtures/sample-interview.md', '--format'],
    ['--format', '--unknown', 'fixtures/sample-interview.md'],
    ['fixtures/sample-interview.md', '--unknown'],
    ['fixtures/sample-interview.md', 'fixtures/sample-interview.json'],
  ]) {
    const result = spawnSync(process.execPath, ['bin/interview-brief.js', ...args], {
      encoding: 'utf8',
    });
    assert.notEqual(result.status, 0, args.join(' '));
    assert.match(result.stderr, /Usage: interview-brief/);
  }
});

test('CLI rejects duplicate format options in either ordering', () => {
  for (const args of [
    ['--format', 'json', 'fixtures/sample-interview.md', '--format', 'markdown'],
    ['fixtures/sample-interview.md', '--format', 'json', '--format', 'markdown'],
  ]) {
    const result = spawnSync(process.execPath, ['bin/interview-brief.js', ...args], {
      encoding: 'utf8',
    });
    assert.notEqual(result.status, 0, args.join(' '));
    assert.equal(
      result.stderr,
      'Duplicate option: --format.\nUsage: interview-brief <notes.md|json> [--format markdown|json]\n',
    );
  }
});

test('CLI rejects unsupported formats with a diagnostic and usage', () => {
  const result = spawnSync(process.execPath, [
    'bin/interview-brief.js', 'fixtures/sample-interview.md', '--format', 'yaml',
  ], { encoding: 'utf8' });

  assert.notEqual(result.status, 0);
  assert.equal(
    result.stderr,
    'Unsupported format: yaml\nUsage: interview-brief <notes.md|json> [--format markdown|json]\n',
  );
});

test('CLI reports invalid input files without stack traces', () => {
  const directory = mkdtempSync(join(tmpdir(), 'interview-brief-input-'));
  const cases = [
    { name: 'directory', path: directory, message: /not a regular file/ },
    { name: 'missing', path: join(directory, 'missing.md'), message: /Input file not found/ },
    { name: 'malformed JSON', path: join(directory, 'malformed.json'), content: '{bad', message: /Invalid JSON/ },
    { name: 'null JSON', path: join(directory, 'null.json'), content: 'null', message: /JSON input must be an object/ },
    { name: 'array JSON', path: join(directory, 'array.json'), content: '[]', message: /JSON input must be an object/ },
    { name: 'primitive JSON', path: join(directory, 'primitive.json'), content: '42', message: /JSON input must be an object/ },
  ];

  for (const testCase of cases) {
    if (testCase.content !== undefined) writeFileSync(testCase.path, testCase.content);
    const result = spawnSync(process.execPath, ['bin/interview-brief.js', testCase.path], {
      encoding: 'utf8',
    });
    assert.notEqual(result.status, 0, testCase.name);
    assert.match(result.stderr, testCase.message, testCase.name);
    assert.match(result.stderr, /Usage: interview-brief/, testCase.name);
    assert.doesNotMatch(result.stderr, /\n\s+at\s/, testCase.name);
  }
});

test('parser rejects non-files, malformed JSON, and non-object JSON', () => {
  const directory = mkdtempSync(join(tmpdir(), 'interview-brief-parser-'));
  const inputs = [
    { path: directory, message: /not a regular file/ },
    { path: join(directory, 'missing.md'), message: /Input file not found/ },
    { path: join(directory, 'bad.json'), content: '{bad', message: /Invalid JSON/ },
    { path: join(directory, 'null.json'), content: 'null', message: /must be an object/ },
    { path: join(directory, 'array.json'), content: '[]', message: /must be an object/ },
    { path: join(directory, 'string.json'), content: '"notes"', message: /must be an object/ },
  ];

  for (const input of inputs) {
    if (input.content !== undefined) writeFileSync(input.path, input.content);
    assert.throws(() => loadInterviewInput(input.path), error => (
      error instanceof InputError && input.message.test(error.message)
    ));
  }
});

test('parser rejects non-string values for every supported JSON field', () => {
  const directory = mkdtempSync(join(tmpdir(), 'interview-brief-field-types-'));
  const invalidValues = [null, [], {}, 42, true];

  for (const field of ['role', 'job', 'company', 'candidate', 'notes', 'meeting']) {
    for (const value of invalidValues) {
      const input = join(directory, `${field}-${typeof value}-${invalidValues.indexOf(value)}.json`);
      writeFileSync(input, JSON.stringify({ [field]: value }));
      assert.throws(() => loadInterviewInput(input), error => (
        error instanceof InputError
        && error.message === `JSON field "${field}" must be a string: ${input}`
      ), `${field}: ${JSON.stringify(value)}`);
    }
  }
});

test('CLI reports every invalid JSON field type without a stack trace', () => {
  const directory = mkdtempSync(join(tmpdir(), 'interview-brief-cli-field-types-'));
  const invalidValues = [null, [], {}, 42, true];

  for (const field of ['role', 'job', 'company', 'candidate', 'notes', 'meeting']) {
    for (const value of invalidValues) {
      const input = join(directory, `${field}-${typeof value}-${invalidValues.indexOf(value)}.json`);
      writeFileSync(input, JSON.stringify({ [field]: value }));
      const result = spawnSync(process.execPath, ['bin/interview-brief.js', input], {
        encoding: 'utf8',
      });
      assert.notEqual(result.status, 0, `${field}: ${JSON.stringify(value)}`);
      assert.equal(
        result.stderr,
        `JSON field "${field}" must be a string: ${input}\n`
          + 'Usage: interview-brief <notes.md|json> [--format markdown|json]\n',
      );
      assert.doesNotMatch(result.stderr, /\n\s+at\s/);
    }
  }
});

test('JSON fields retain missing, empty, and alias normalization', () => {
  const directory = mkdtempSync(join(tmpdir(), 'interview-brief-normalization-'));
  const input = join(directory, 'input.json');
  writeFileSync(input, JSON.stringify({ role: '', job: 'Engineer', candidate: '', notes: 'Evidence' }));

  assert.deepEqual(loadInterviewInput(input), {
    source: input,
    role: 'Engineer',
    company: '',
    candidate: 'Evidence',
    meeting: '',
  });
});

test('JSON aliases replace whitespace-only primary fields', () => {
  const directory = mkdtempSync(join(tmpdir(), 'interview-brief-whitespace-aliases-'));
  const input = join(directory, 'input.json');
  writeFileSync(input, JSON.stringify({
    role: ' \t ',
    job: ' Platform engineer ',
    candidate: '\n ',
    notes: ' Shipped release automation ',
  }));

  assert.deepEqual(loadInterviewInput(input), {
    source: input,
    role: 'Platform engineer',
    company: '',
    candidate: 'Shipped release automation',
    meeting: '',
  });
});

test('CLI builds grounded evidence from aliases after whitespace normalization', () => {
  const directory = mkdtempSync(join(tmpdir(), 'interview-brief-cli-whitespace-aliases-'));
  const input = join(directory, 'input.json');
  writeFileSync(input, JSON.stringify({
    role: '   ',
    job: 'Platform engineer; Own release automation',
    company: 'Developer tools',
    candidate: '\t',
    notes: 'Shipped release automation',
  }));

  const output = execFileSync(process.execPath, [
    'bin/interview-brief.js', input, '--format', 'json',
  ], { encoding: 'utf8' });
  const brief = JSON.parse(output);

  assert.deepEqual(brief.roleSignals, ['Platform engineer', 'Own release automation']);
  assert.deepEqual(brief.tailoredTalkingPoints, [
    'Connect your release experience to the role evidence.',
    'Connect your automation experience to the role evidence.',
  ]);
  assert.ok(!brief.risks.includes('Role evidence is missing; keep prep generic.'));
  assert.ok(!brief.assumptions.includes('role evidence was not provided.'));
  assert.ok(!brief.assumptions.includes('candidate evidence was not provided.'));
});

test('CLI reports unreadable input without a stack trace', { skip: process.platform === 'win32' }, () => {
  const directory = mkdtempSync(join(tmpdir(), 'interview-brief-unreadable-'));
  const input = join(directory, 'notes.md');
  writeFileSync(input, '# Role\nEngineer');
  chmodSync(input, 0o000);

  const result = spawnSync(process.execPath, ['bin/interview-brief.js', input], {
    encoding: 'utf8',
  });
  chmodSync(input, 0o600);

  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Cannot read input file/);
  assert.match(result.stderr, /Usage: interview-brief/);
  assert.doesNotMatch(result.stderr, /\n\s+at\s/);
});
