// 앱 부트스트랩: 씬 생성과 렌더 루프 시작
import { createScene } from './scene/scene';

const app = document.getElementById('app')!;
const { start } = createScene(app);
start();
