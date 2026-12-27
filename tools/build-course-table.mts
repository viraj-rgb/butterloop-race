/** Writes src/core/course-table.json, which the server checks laps against. Run it again after changing a road or how a car drives: node tools/build-course-table.mts */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildCourseTable } from './course-table.ts';

const out = fileURLToPath(new URL('../src/core/course-table.json', import.meta.url)), text = `${JSON.stringify(buildCourseTable())}\n`;
writeFileSync(out, text);
process.stdout.write(`${out}: ${(text.length / 1024).toFixed(1)} KB\n`);
