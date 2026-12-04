/**
 * 大肥鱼构建脚本(第二段):把引擎 bundle 与资源拷进 dist/,凑齐发布载荷。
 * 第一段的 esbuild 打包在 package.json 的 build:js 里,输出暂存文件 build-engine.tmp.js:
 *   dist/autoload.js      — 入口(经典脚本,原样拷贝)
 *   dist/pet-engine.js    — 打包好的引擎 bundle(未压缩、保留注释,dist 即满足 AGPL 对应源码)
 *   dist/assets/whale/…   — 鲸鱼「大肥鱼」的模型与贴图(全套配色/服装,引擎按需加载,
 *                           初始只拉当前装扮约 2MB)
 *   dist/assets/kitten/…  — 哈基米(kitten)的模型与贴图(5 套配色,无服装轴)
 *
 * 引擎代码与贴图自带于本仓库(vendor/ = 引擎与角色代码,assets/ = 模型与贴图),完全独立:
 * 更新引擎时从上游 Coopanion 仓库同步,注意保留 AGPL 许可头。
 */
import { copyFileSync, cpSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, 'dist');
const staged = join(here, 'build-engine.tmp.js');

rmSync(dist, { recursive: true, force: true });

copyFileSync(staged, join(dist, 'pet-engine.js'));
rmSync(staged, { force: true });
copyFileSync(join(here, 'src', 'autoload.js'), join(dist, 'autoload.js'));

/* 每只宠物:model.json + 全部资源目录(figure/face 的 js 是代码,已随 bundle 打包,不进 assets;
   thumbs 是衣柜/轮盘的预览小图) */
const PETS = [
  { id: 'whale', dirs: ['tex', 'feat', 'outfits', 'schemes', 'thumbs'] },
  { id: 'kitten', dirs: ['tex', 'schemes', 'thumbs'] },
];
for (const { id, dirs } of PETS) {
  const src = join(here, 'assets', id);
  const out = join(dist, 'assets', id);
  mkdirSync(out, { recursive: true });
  copyFileSync(join(src, 'model.json'), join(out, 'model.json'));
  for (const d of dirs) cpSync(join(src, d), join(out, d), { recursive: true });
}

console.log('build ok → dist/');
