import fs from 'fs';
import path from 'path';
import { runAxisQA } from '../src/qa/AxisLab_QA_Runner.ts';

const report = await runAxisQA({
  sourceReader: (rel) => {
    try {
      return fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    } catch {
      return null;
    }
  },
});

console.log(JSON.stringify(report, null, 2));
if (report.criticalFails > 0 || report.mediumFails > 0) {
  process.exitCode = 1;
}
