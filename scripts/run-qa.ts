import fs from 'fs';
import path from 'path';
import { runAxisQA } from '../src/qa/AxisLab_QA_Runner.ts';

const workerEntryPath = path.resolve(process.cwd(), 'src/engines/nesting/nestingWorkerEntry.ts');
const workerFacadePath = path.resolve(process.cwd(), 'src/engines/NestingWorker.ts');
const hasWorkerEntry = fs.existsSync(workerEntryPath);
const facadeText = fs.existsSync(workerFacadePath) ? fs.readFileSync(workerFacadePath, 'utf8') : '';
const hasLegacyBlobSource = /\bNESTING_WORKER_SOURCE\b/.test(facadeText);
const workerSyntax =
  hasWorkerEntry && !hasLegacyBlobSource
    ? 'PASS (native TS module)'
    : `FAIL (hasWorkerEntry=${hasWorkerEntry}, hasLegacyBlobSource=${hasLegacyBlobSource})`;

if (workerSyntax.startsWith('FAIL')) {
  process.exitCode = 1;
}

const report = await runAxisQA({
  sourceReader: (rel) => {
    try {
      return fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
    } catch {
      return null;
    }
  },
});

console.log(JSON.stringify({ ...report, workerSyntax }, null, 2));
if (report.criticalFails > 0 || report.mediumFails > 0 || !workerSyntax.startsWith('PASS')) {
  process.exitCode = 1;
}
