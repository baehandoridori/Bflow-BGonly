# 사무실 고양이 3차 — 확정한 시안의 소스

2026-12-24 에 한솔이 만져 보고 고른 그림과 움직임이다. 앱으로 옮길 때 이 숫자를 그대로 쓴다(다시 그리지 않는다). 설계는 `docs/superpowers/specs/2026-12-23-office-cat-design.md` 의 8절, 까만 고양이의 그림은 옆 폴더 `2026-12-23-office-cat` 의 것이다.

| 파일 | 담긴 것 | 앱의 자리(`src/features/office/cat/`) |
|---|---|---|
| `kitten.js` | 로우폴리 아기 고양이의 조각 · 털 그림(`tux`) · 몸짓 | `art/kittenFur.ts` · `render/KittenModel.ts` (`tests/officeKittenArt.test.ts` 가 하나하나 견준다) |
| `stage.js` | 장면을 그리는 바탕, 아기 고양이를 비추는 빛과 카메라, 작은 그림(공 · 깃털 · 물고기 · 마우스 · 쪽지) | `render/KittenSprite.ts` · `art/kittenBits.ts` |
| `solid.js` · `tower.js` | 상자로 짓는 가구 — 밧줄 기둥과 도넛 방석, 고른 색 | `art/catFurniture.ts` |
| `play3.js` | 밧줄 기둥과 방석에서 노는 장면(공을 치다 되맞기 · 구멍에 숨기 · 머리만 얹기) | `kittenDay.ts` · `render/kittenManner.ts` · `render/kittenExtras.ts` |
| `rod.js` | 낚싯대 놀이판: 줄의 흔들림, 좇다가 씰룩이고 뛰어오르기, 끝에 다는 것 셋 | `catBait.ts` · `render/CatRod.ts` · `render/CatThread.ts` |
| `gift.js` | 첫 만남 — 문 앞의 상자, 앞발, 부스러기, 나오는 차례 | `catParcel.ts` · `art/catParcel.ts` · `render/CatParcel.ts` · `render/CatMeeting.ts` |
| `scenes.js` | 나머지 장면: 한 줄로 따라가기 · 헬리콥터 · 머리 위 · 우편 · 얼굴에 달라붙기 · 단체 사진 | `kittenPlay.ts` · `catAnchor.ts` · `render/CatLetters.ts` · `render/CatLens.ts` |
| `fresh.js` | 주니어 일기의 종이와 글씨, 포개져 자기 | `ui/CatDiary.tsx` · `kittenDiary.ts` · `kittenDay.ts` |
| `next.js` | 한솔이 본 카드(고른 색과 약속한 글) | — |

카드의 글 가운데 직급 이야기(승진 · 인턴 · 사원증)는 한솔이 '굳이 하지 않아도 좋을 듯'이라고 해서 모두 뺐다. 앱에도 넣지 않는다.
