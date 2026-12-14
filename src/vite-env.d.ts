/// <reference types="vite/client" />

// GLB 모델은 `?url` 접미사로 가져온다 (vite/client 가 `*?url` 을 string 으로 선언해 둠).
// 접미사 없이 가져오는 경우를 위한 보조 선언.
declare module '*.glb' {
  const src: string;
  export default src;
}
