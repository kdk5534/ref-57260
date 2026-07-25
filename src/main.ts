// 앱 부트스트랩: 씬 생성과 렌더 루프 시작 (?showcase 진입 시 부품 쇼케이스)
import { createScene } from './scene/scene';

const app = document.getElementById('app')!;
const handle = createScene(app);

if (location.search.includes('showcase')) {
  const { buildShowcase } = await import('./dev/showcase');
  buildShowcase(handle);
}

handle.start();
