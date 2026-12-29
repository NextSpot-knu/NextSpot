import { fontFamilies } from './tokens';

// Freesentation(OFL, 공식 배포본 2.001 TTF — assets/fonts/OFL.txt). 굵기마다 family 이름이 하나다(안드로이드).
// 키 = tokens.fontFamilies 의 값 = 파일 이름. 이름을 바꾸면 tokens.test.ts 가 파일이 없다고 깨진다.
// 파일은 웹 글꼴(apps/web/public/fonts)과 같은 한글·한자 범위로 줄인 것이다 — 없는 글자는 기기 글꼴로 그려진다.
// 안드로이드는 fontFiles.android.ts 를 쓴다.
export const FONT_FILES = {
  [fontFamilies.regular]: require('../../assets/fonts/Freesentation-4Regular.ttf'),
  [fontFamilies.medium]: require('../../assets/fonts/Freesentation-5Medium.ttf'),
  [fontFamilies.semibold]: require('../../assets/fonts/Freesentation-6SemiBold.ttf'),
  [fontFamilies.bold]: require('../../assets/fonts/Freesentation-7Bold.ttf'),
  [fontFamilies.extrabold]: require('../../assets/fonts/Freesentation-8ExtraBold.ttf'),
  [fontFamilies.black]: require('../../assets/fonts/Freesentation-9Black.ttf'),
};
