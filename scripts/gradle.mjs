// Roda o Gradle wrapper do projeto Android com caminho explícito (gradlew.bat no Windows, ./gradlew no resto).
// Uso: node scripts/gradle.mjs assembleDebug
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const androidDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'android');
const isWin = process.platform === 'win32';
const wrapper = path.join(androidDir, isWin ? 'gradlew.bat' : 'gradlew');

const r = spawnSync(isWin ? `"${wrapper}"` : wrapper, process.argv.slice(2), { cwd: androidDir, stdio: 'inherit', shell: isWin });
process.exit(r.status ?? 1);
