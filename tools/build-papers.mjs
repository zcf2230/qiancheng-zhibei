/* 历年真题接入（部署包保持轻量）：
 *   hub/ 内只放 index.json（几 KB），不放 PDF；
 *   近两年 PDF → 作为 GitHub Release 单个资源直链（点击才请求）
 *   更早年份   → 两个合集 ZIP（考研/考公）
 *
 * 用法：node tools/build-papers.mjs ["源目录"] ["产物目录"]
 * 产物目录默认 C:/Users/34264/Desktop/真题合集（zips + assets 待上传）
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = process.argv[2] || 'C:/Users/34264/Desktop/学学学';
const OUT = process.argv[3] || 'C:/Users/34264/Desktop/真题合集';
const TAR = 'C:/Windows/System32/tar.exe';
const TAG = 'papers-archive-2026-12';
const REL = `https://github.com/zcf2230/qiancheng-zhibei/releases/download/${TAG}`;
const TODAY = '2026-12-08';
const KB = n => Math.round(n / 1024);
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });

const KAO = path.join(root, 'hub/modules/kaoyan/renderer/papers');
const GK = path.join(root, 'hub/modules/gongkao/papers');
for (const dir of [KAO, GK]) {
  if (!fs.existsSync(dir)) continue;
  for (const f of fs.readdirSync(dir)) {
    if (f === 'index.json') continue;
    fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  }
}

function stage(src, dst) {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  return fs.statSync(dst).size;
}

/* ---------------- 考研 ---------------- */
const KAO_OLD = path.join(OUT, 'kaoyan-old');
const KAO_RECENT = [2025, 2026];
const KAO_SPECS = [
  { key: 'politics', label: '考研政治', all: range(2017, 2026), pick: y => [
    ['题目', `考研政治真题2017-2026/${y}年考研政治真题（题目卷）.pdf`],
    ['答案解析', `考研政治真题2017-2026/${y}年考研政治真题（答案解析卷）.pdf`] ] },
  { key: 'english1', label: '考研英语一', all: range(2017, 2026), pick: y => [
    ['试题', `考研英语一真题2017-2026/${y}年考研英语一真题.pdf`],
    ['答案解析', `考研英语一真题2017-2026/${y}年考研英语一真题答案.pdf`] ] },
  { key: 'english2', label: '考研英语二', all: range(2017, 2026), pick: y => [
    ['题目', `考研英语二真题2017-2026/${y}年/${y}年考研英语二真题（题目卷）.pdf`],
    ['答案解析', `考研英语二真题2017-2026/${y}年/${y}年考研英语二真题（答案解析卷）.pdf`] ] },
  { key: 'math1', label: '考研数学一', all: range(2021, 2026), pick: y => [
    ['试题', `考研数学一真题2021-2026/${y}年考研数学一真题.pdf`],
    ['答案解析', `考研数学一真题2021-2026/${y}年考研数学一答案解析.pdf`] ] },
  { key: 'math3', label: '考研数学三', all: range(2017, 2026), pick: y => [
    ['题目', `考研数学三真题2017-2026/${y}年/题目.pdf`],
    ['答案与解析', `考研数学三真题2017-2026/${y}年/答案与解析.pdf`] ] },
  { key: 'jrl', label: '396 经济类联考', all: range(2017, 2026), pick: y => [
    ['试题', `396真题2017-2026/${y}年/${y}年试题.pdf`],
    ['解析', `396真题2017-2026/${y}年/${y}年解析.pdf`] ] }
];

const kaoIndex = { updatedAt: TODAY, archive: { url: `${REL}/kaoyan-old.zip`, mb: 0 }, subjects: [] };
let kaoOldBytes = 0, recentBytes = 0, recentCount = 0;
for (const spec of KAO_SPECS) {
  const years = [];
  for (const y of spec.all.slice().sort((a, b) => b - a)) {
    if (KAO_RECENT.includes(y)) {
      const items = [];
      for (const [label, rel] of spec.pick(y)) {
        const kind = /答案|解析/.test(label) ? 'a' : 'q';
        const asset = `kaoyan-${spec.key}-${y}-${kind}.pdf`;
        const size = stage(path.join(SRC, rel), path.join(OUT, 'assets', asset));
        if (!size) continue;
        recentBytes += size; recentCount++;
        items.push({ label, url: `${REL}/${asset}`, kb: KB(size) });
      }
      if (items.length) years.push({ year: y, items });
    } else {
      let staged = 0;
      for (const [label, rel] of spec.pick(y)) {
        const size = stage(path.join(SRC, rel), path.join(KAO_OLD, spec.label, `${y}-${label}${path.extname(rel)}`));
        if (size) { staged++; kaoOldBytes += size; }
      }
      if (staged) years.push({ year: y, zip: `${REL}/kaoyan-old.zip` });
    }
  }
  kaoIndex.subjects.push({ key: spec.key, label: spec.label, years });
}
fs.writeFileSync(path.join(KAO, 'index.json'), JSON.stringify(kaoIndex));

/* ---------------- 考公 ---------------- */
const GK_OLD = path.join(OUT, 'gongkao-old');
const GK_SPECS = [
  { key: 'guokao', label: '国考', all: [2027], recent: [2027], pick: () => [
    ['行测·副省级（含解析）', '2027年国考真题/行测真题及答案解析_副省级.pdf', 'xingce-fu'],
    ['行测·地市级（含解析）', '2027年国考真题/行测真题及答案解析_地市级.pdf', 'xingce-di'],
    ['行测·行政执法类（含解析）', '2027年国考真题/行测真题及答案解析_行政执法类.pdf', 'xingce-zf'],
    ['申论·副省级（含解析）', '2027年国考真题/申论真题及答案解析_副省级.pdf', 'shenlun-fu'],
    ['申论·地市级（含解析）', '2027年国考真题/申论真题及答案解析_地市级.pdf', 'shenlun-di'],
    ['申论·行政执法类（含解析）', '2027年国考真题/申论真题及答案解析_行政执法类.pdf', 'shenlun-zf']
  ] },
  { key: 'zhejiang', label: '浙江省考', all: range(2016, 2025), recent: [2024, 2025], pick: y => [
    ['行测真题', `浙江省考近十年真题/${y}/浙江省考${y}年行测真题.pdf`],
    ['行测答案解析', `浙江省考近十年真题/${y}/浙江省考${y}年行测答案解析.pdf`],
    ['申论真题', `浙江省考近十年真题/${y}/浙江省考${y}年申论真题.pdf`],
    ['申论参考答案', `浙江省考近十年真题/${y}/浙江省考${y}年申论参考答案.pdf`] ] },
  { key: 'shandong', label: '山东省考', all: range(2016, 2023), recent: [2021, 2022, 2023], pick: y => {
    const map = {
      2016: [['行测题目', '行测-题目.pdf'], ['行测答案', '行测-答案.pdf'], ['申论题目', '申论-题目.pdf'], ['申论答案', '申论-答案.pdf']],
      2017: [['行测题目', '行测-题目.pdf'], ['行测答案', '行测-答案.pdf'], ['申论题目', '申论-题目.pdf'], ['申论答案', '申论-答案.pdf']],
      2018: [['行测题目', '行测-题目.pdf'], ['行测答案', '行测-答案.pdf'], ['申论题目', '申论-题目.pdf'], ['申论答案', '申论-答案.pdf']],
      2019: [['行测题目', '行测-题目.pdf'], ['行测答案', '行测-答案.pdf'], ['申论题目', '申论-题目.pdf'], ['申论答案', '申论-答案.pdf']],
      2020: [['行测题目', '行测-题目.pdf'], ['行测答案', '行测-答案.pdf'], ['申论题目', '申论-题目.pdf'], ['申论答案', '申论-答案.pdf']],
      2021: [['行测题目', '行测-题目.pdf'], ['行测答案', '行测-答案.pdf'], ['申论题目', '申论-题目.pdf']],
      2022: [['行测题目', '行测-题目.pdf'], ['申论题目', '申论-题目.pdf'], ['申论答案', '申论-答案.pdf']],
      2023: [['行测题目', '行测-题目.pdf'], ['行测答案', '行测-答案.pdf'], ['申论题目与答案', '申论-题目与答案.pdf']]
    };
    return (map[y] || []).map(([label, name]) => [label, `山东省考真题/${y}年度山东省考/${name}`]);
  } }
];
const gkIndex = { updatedAt: TODAY, archive: { url: `${REL}/gongkao-old.zip`, mb: 0 }, exams: [] };
let gkOldBytes = 0;
for (const spec of GK_SPECS) {
  const years = [];
  for (const y of spec.all.slice().sort((a, b) => b - a)) {
    if (spec.recent.includes(y)) {
      const items = [];
      for (const [label, rel, slug] of spec.pick(y)) {
        const kind = /答案/.test(label) ? 'a' : 'q';
        const subj = /申论/.test(label) ? 'shenlun' : 'xingce';
        const asset = slug ? `gongkao-${spec.key}-${y}-${slug}.pdf` : `gongkao-${spec.key}-${y}-${subj}-${kind}.pdf`;
        const size = stage(path.join(SRC, rel), path.join(OUT, 'assets', asset));
        if (!size) continue;
        recentBytes += size; recentCount++;
        items.push({ label, url: `${REL}/${asset}`, kb: KB(size) });
      }
      if (items.length) years.push({ year: y, items });
    } else {
      let staged = 0;
      for (const [label, rel] of spec.pick(y)) {
        const size = stage(path.join(SRC, rel), path.join(GK_OLD, spec.label, `${y}-${label}${path.extname(rel)}`));
        if (size) { staged++; gkOldBytes += size; }
      }
      if (staged) years.push({ year: y, zip: `${REL}/gongkao-old.zip` });
    }
  }
  gkIndex.exams.push({ key: spec.key, label: spec.label, years });
}

function writeReadme(dir, title) {
  fs.writeFileSync(path.join(dir, 'README.txt'),
    `${title}\n\n目录按科目/年份整理，文件名包含年份与题目/答案类型。\n数据整理自用户本地题库，仅供备考参考。\n生成日期：${TODAY}\n`);
}
writeReadme(KAO_OLD, '前程指北 · 考研历年真题合集（旧年份）');
writeReadme(GK_OLD, '前程指北 · 考公历年真题合集（旧年份）');
function zip(dir, out) {
  if (!fs.existsSync(dir) || fs.readdirSync(dir).length === 0) return 0;
  fs.rmSync(out, { force: true });
  const r = spawnSync(TAR, ['-a', '-c', '-f', out, '-C', dir, '.'], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error('打包失败：' + out);
  return fs.statSync(out).size;
}
const kaoZip = zip(KAO_OLD, path.join(OUT, 'kaoyan-old.zip'));
const gkZip = zip(GK_OLD, path.join(OUT, 'gongkao-old.zip'));
kaoIndex.archive.mb = Math.round(kaoZip / 1048576);
gkIndex.archive.mb = Math.round(gkZip / 1048576);
fs.writeFileSync(path.join(KAO, 'index.json'), JSON.stringify(kaoIndex));
fs.writeFileSync(path.join(GK, 'index.json'), JSON.stringify(gkIndex));

console.log(`近两年单篇 PDF：${recentCount} 个 / ${(recentBytes / 1048576).toFixed(1)} MB → ${path.join(OUT, 'assets')}`);
console.log(`旧年份合集：考研 ${kaoIndex.archive.mb} MB、考公 ${gkIndex.archive.mb} MB`);
console.log('hub 内不再包含 PDF，仅保留 index.json');