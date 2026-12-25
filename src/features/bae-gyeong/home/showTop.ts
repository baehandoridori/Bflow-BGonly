/**
 * 이 칸의 위쪽이 화면 위로 오게 스크롤 칸(main) 하나만 굴린다.
 * scrollIntoView 는 스크롤 막대가 없는 바깥 틀까지 밀 수 있어서, 앱의 머리줄이 화면 밖으로 나가고 되돌릴 길도 없다.
 */
export function showTop(el: HTMLElement | null, calm: boolean): void {
  const main = el?.closest('main'); if (!el || !main) return;
  main.scrollTo({ top: main.scrollTop + el.getBoundingClientRect().top - main.getBoundingClientRect().top, behavior: calm ? 'auto' : 'smooth' });
}
