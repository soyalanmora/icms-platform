#!/usr/bin/env node
/**
 * Renombra el prefijo de la plataforma ("icms") en todo el repositorio.
 *
 *   pnpm rename:platform <prefijo>            # p.ej. pnpm rename:platform creditos
 *   pnpm rename:platform <prefijo> --dry-run  # solo muestra qué cambiaría
 *
 * Respeta mayúsculas: icms -> creditos, ICMS -> CREDITOS, Icms -> Creditos.
 * Afecta: scope npm (@icms/*), bases de datos (icms_*), contenedores, exchange
 * de RabbitMQ (icms.events), credenciales de ejemplo, bucket de MinIO, docs.
 *
 * Solo toca archivos versionados en git (no node_modules, dist, .env locales).
 * Revisa el diff resultante antes de commitear.
 */
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const OLD = 'icms';
const ROOT = process.cwd();
const SELF = relative(ROOT, fileURLToPath(import.meta.url));
const SKIP = new Set(['pnpm-lock.yaml', SELF]);

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const prefix = args.find((a) => !a.startsWith('--'));

if (!prefix || !/^[a-z][a-z0-9]{1,19}$/.test(prefix)) {
  console.error('Uso: pnpm rename:platform <prefijo> [--dry-run]');
  console.error('El prefijo va en minúsculas, solo letras y números (2-20), p.ej. "creditos".');
  console.error('Sin guiones: se usa en nombres de BD (creditos_auth) y en el scope npm (@creditos/*).');
  process.exit(1);
}
if (prefix === OLD) {
  console.error(`El prefijo ya es "${OLD}".`);
  process.exit(1);
}

let files;
try {
  files = execSync('git ls-files -z', { cwd: ROOT, encoding: 'utf-8' }).split('\0').filter(Boolean);
} catch {
  console.error('Este script debe ejecutarse en la raíz de un repositorio git.');
  process.exit(1);
}

const upper = prefix.toUpperCase();
const capital = prefix[0].toUpperCase() + prefix.slice(1);
const replaceCase = (m) => (m === m.toUpperCase() ? upper : m[0] === m[0].toUpperCase() ? capital : prefix);
const PATTERN = new RegExp(OLD, 'gi');

let changedFiles = 0;
let total = 0;
for (const file of files) {
  if (SKIP.has(file)) continue;
  const full = join(ROOT, file);
  let content;
  try {
    content = readFileSync(full, 'utf-8');
  } catch {
    continue; // borrado en el working tree
  }
  if (content.includes('\0')) continue; // binario
  const hits = content.match(PATTERN);
  if (!hits) continue;
  changedFiles++;
  total += hits.length;
  if (dryRun) console.log(`  ${hits.length.toString().padStart(3)}  ${file}`);
  else writeFileSync(full, content.replace(PATTERN, replaceCase));
}

const pathsWithOld = files.filter((f) => f.toLowerCase().includes(OLD));
if (pathsWithOld.length) {
  console.warn(`⚠️  Rutas que contienen "${OLD}" (no se renombran automáticamente):`);
  for (const p of pathsWithOld) console.warn(`   ${p}`);
}

if (dryRun) {
  console.log(`\n(dry-run) ${total} reemplazos en ${changedFiles} archivos. No se escribió nada.`);
} else if (changedFiles === 0) {
  console.log(`No se encontró "${OLD}" en ningún archivo. ¿Ya fue renombrado?`);
} else {
  console.log(`✅ ${OLD} -> ${prefix}: ${total} reemplazos en ${changedFiles} archivos.`);
  console.log('Siguiente: revisa el diff, ejecuta pnpm install && pnpm build.');
  console.log('Si ya tenías volúmenes de Docker con las BD antiguas, recréalos (pnpm infra:down -v) para que');
  console.log('el script de initdb cree las nuevas bases de datos.');
}
