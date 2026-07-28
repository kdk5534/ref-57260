import { defineConfig } from 'vite';

export default defineConfig({
  server: { port: 5173 },
  build: { target: 'es2022' },
  test: {
    // 전수 스윕 테스트(역행 랙 6만 스텝 × 3단언, 캘린더 36,525일)는 기본 5초에 근접한다.
    // 부품이 늘어 조립 비용이 커지면 병렬 실행 부하에 따라 흔들리므로 여유를 준다.
    testTimeout: 20000,
  },
});
