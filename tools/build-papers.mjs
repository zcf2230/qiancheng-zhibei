/* 把本地历年真题整理进两个模块：
 *   考研：hub/modules/kaoyan/renderer/papers/  ← 2025~2026（政治/英语一/英语二/数学一/数学三/396）
 *   考公：hub/modules/gongkao/papers/          ← 浙江 2024~2025、山东 2022~2023
 * 只拷贝 PDF，并生成各自的 index.json（几 KB）。页面打开时不加载 PDF，点击才打开。
 *
 * 用法：node tools/build-papers.mjs ["源目录，默认 C:/Users/34264/Desktop/学学学"]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = process.argv[2] || 'C:/Users/34264/Desktop/学学学';
const KB = n => Math.round(n / 1024);

function copy(src, dst) {
  if (!fs.existsSync(src)) throw new Error('缺少源文件：' + src);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  return fs.statSync(dst).size;
}

/* ---------------- 考研 ---------------- */
const KAO = path.join(root, 'hub/modules/kaoyan/renderer/papers');
const KAO_SRC = path.join(SRC);
const KAO_SPECS = [
  { key: 'politics', label: '考研政治', years: [2025, 2026], pick: y => [
    ['题目', `考研政治真题2017-2026/${y}年考研政治真题（题目卷）.pdf`],
    ['答案解析', `考研政治真题2017-2026/${y}年考研政治真题（答案解析卷）.pdf`] ] },
  { key: 'english1', label: '考研英语一', years: [2025, 2026], pick: y => [
    ['试题', `考研英语一真题2017-2026/${y}年考研英语一真题.pdf`],
    ['答案解析', `考研英语一真题2017-2026/${y}年考研英语一真题答案.pdf`] ] },
  { key: 'english2', label: '考研英语二', years: [2025, 2026], pick: y => [
    ['题目', `考研英语二真题2017-2026/${y}年/${y}年考研英语二真题（题目卷）.pdf`],
    ['答案解析', `考研英语二真题2017-2026/${y}年/${y}年考研英语二真题（答案解析卷）.pdf`] ] },
  { key: 'math1', label: '考研数学一', years: [2025, 2026], pick: y => [
    ['试题', `考研数学一真题2021-2026/${y}年考研数学一真题.pdf`],
    ['答案解析', `考研数学一真题2021-2026/${y}年考研数学一答案解析.pdf`] ] },
  { key: 'math3', label: '考研数学三', years: [2025, 2026], pick: y => [
    ['题目', `考研数学三真题2017-2026/${y}年/题目.pdf`],
    ['答案与解析', `考研数学三真题2017-2026/${y}年/答案与解析.pdf`] ] },
  { key: 'jrl', label: '396 经济类联考', years: [2025, 2026], pick: y => [
    ['试题', `396真题2017-2026/${y}年/${y}年试题.pdf`],
    ['解析', `396真题2017-2026/${y}年/${y}年解析.pdf`] ] }
];

const kaoIndex = { updatedAt: '2026-12-08', subjects: [] };
let kaoBytes = 0;
for (const spec of KAO_SPECS) {
  const years = [];
  for (const y of spec.years) {
    const items = [];
    for (const [label, rel] of spec.pick(y)) {
      const ext = path.extname(rel);
      const kind = label === '答案解析' || label === '答案与解析' || label === '解析' ? 'a' : 'q';
      const outRel = `${spec.key}/${y}-${kind}${ext}`;
      const size = copy(path.join(KAO_SRC, rel), path.join(KAO, outRel));
      kaoBytes += size;
      items.push({ label, file: outRel, kb: KB(size) });
    }
    years.push({ year: y, items });
  }
  kaoIndex.subjects.push({ key: spec.key, label: spec.label, years });
}
fs.writeFileSync(path.join(KAO, 'index.json'), JSON.stringify(kaoIndex));

/* ---------------- 考公 ---------------- */
const GK = path.join(root, 'hub/modules/gongkao/papers');
const GK_SPECS = [
  { key: 'zhejiang', label: '浙江省考', years: [2024, 2025], pick: y => [
    ['行测真题', `浙江省考近十年真题/${y}/浙江省考${y}年行测真题.pdf`],
    ['行测答案解析', `浙江省考近十年真题/${y}/浙江省考${y}年行测答案解析.pdf`],
    ['申论真题', `浙江省考近十年真题/${y}/浙江省考${y}年申论真题.pdf`],
    ['申论参考答案', `浙江省考近十年真题/${y}/浙江省考${y}年申论参考答案.pdf`] ] },
  { key: 'shandong', label: '山东省考', years: [2021, 2022, 2023], pick: y => ({
    2021: [['行测题目', '行测-题目.pdf'], ['行测答案', '行测-答案.pdf'], ['申论题目', '申论-题目.pdf']],
    2022: [['行测题目', '行测-题目.pdf'], ['申论题目', '申论-题目.pdf'], ['申论答案', '申论-答案.pdf']],
    2023: [['行测题目', '行测-题目.pdf'], ['行测答案', '行测-答案.pdf'], ['申论题目与答案', '申论-题目与答案.pdf']]
  }[y] || []).map(([label, name]) => [label, `山东省考真题/${y}年度山东省考/${name}`]) }
];
const gkIndex = { updatedAt: '2026-12-08', exams: [] };
let gkBytes = 0;
for (const spec of GK_SPECS) {
  const years = [];
  for (const y of spec.years) {
    const items = [];
    for (const [label, rel] of spec.pick(y)) {
      const srcAbs = path.join(SRC, rel);
      if (!fs.existsSync(srcAbs)) continue;      // 个别年份缺答案，跳过而不是中断
      const ext = path.extname(rel);
      const kind = /答案/.test(label) ? 'a' : 'q';
      const subj = /申论/.test(label) ? 'shenlun' : 'xingce';
      const outRel = `${spec.key}/${y}-${subj}-${kind}${ext}`;
      const size = copy(srcAbs, path.join(GK, outRel));
      gkBytes += size;
      items.push({ label, file: outRel, kb: KB(size) });
    }
    years.push({ year: y, items });
  }
  gkIndex.exams.push({ key: spec.key, label: spec.label, years });
}
fs.writeFileSync(path.join(GK, 'index.json'), JSON.stringify(gkIndex));

console.log(`考研 papers：${kaoIndex.subjects.length} 科 / ${(kaoBytes / 1048576).toFixed(1)} MB`);
console.log(`考公 papers：${gkIndex.exams.length} 类 / ${(gkBytes / 1048576).toFixed(1)} MB`);