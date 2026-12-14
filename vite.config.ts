import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// 단일 HTML 파일 배포: JS/CSS/GLB 전부 index.html 안에 인라인된다.
// GLB 는 `import url from './foo.glb?url'` 로 가져오면 빌드 시 data: URI 가 된다.
export default defineConfig({
  plugins: [viteSingleFile()],
  base: './',
  assetsInclude: ['**/*.glb'],
  build: {
    assetsInlineLimit: 100000000,
    cssCodeSplit: false,
    target: 'es2022',
    outDir: 'dist',
  },
});
