// Every string the student sees, per student language (course.yaml `language`). Plain strings only: the
// webview gets a JSON copy, and {name} marks a value filled in there. Course packs refer to some of these by
// name (course-author skill, references/language-<code>.md 5), so change both together.
const vi = {
  lang: 'vi',
  check: 'Kiểm tra',
  checking: 'Đang kiểm tra…',
  preview: 'Xem trước',
  results: 'Kết quả',
  console: 'Console',
  hints: 'Gợi ý',
  hintLevel: ['Gợi ý 1: Hướng đi', 'Gợi ý 2: Ý chính', 'Gợi ý 3: Gõ theo mẫu'],
  hintLockedCheckFirst: 'Hãy bấm Kiểm tra trước.',
  hintLockedCheckAgain: 'Hãy sửa bài rồi bấm Kiểm tra thêm một lần nữa.',
  hintLockedPrevious: 'Hãy xem gợi ý trước đó trước.',
  hintNoneNeeded: 'Bạn đã đạt mọi yêu cầu, không cần gợi ý.',
  hintNoL3: 'Bài này không có phần gõ theo mẫu. Hãy giơ tay gọi giáo viên.',
  hintTypeAlong: 'Gõ lại đoạn mã này vào file, ngay dưới dòng:',
  hintNoRule: 'Chưa có gợi ý cho lỗi này. Hãy giơ tay gọi giáo viên.',
  passed: 'Bạn đã hoàn thành bài này!',
  passedCount: 'Đạt {n}/{total} yêu cầu',
  runtimeError: 'Lỗi khi chạy mã',
  loopTooLong: 'Vòng lặp chạy quá lâu nên đã bị dừng (dòng {line}).',
  hardButton: 'Khó hiểu?',
  hardNoted: 'Đã ghi lại. Nếu vẫn chưa hiểu, hãy giơ tay hỏi giáo viên.',
  notRunYet: 'Bấm Kiểm tra để chấm bài.',
  missingFile: 'Không tìm thấy file: {path}',
  markDone: 'Đã đọc xong',
  done: 'Đã đọc xong ✓',
  correct: 'Đúng rồi!',
  wrong: 'Chưa đúng. Hãy thử lại.',
  next: 'Bài tiếp theo →',
  openFile: 'Mở file bài làm',
  reset: 'Làm lại từ đầu',
  resetConfirm: 'Làm lại bài này từ đầu? Mã bạn đã viết trong bài này sẽ bị xóa.',
  resetAll: 'Xóa hết',
  resetAllConfirm: 'Xóa toàn bộ tiến độ và mọi bài làm trong thư mục work của khóa học này? Không thể hoàn tác.',
  carryTitle: 'Bạn chưa hoàn thành bài trước. Bắt đầu bài này thế nào?',
  carryMine: 'Tiếp tục với mã của bạn',
  carryFinished: 'Bắt đầu từ bài trước đã hoàn thành',
  noCourse: 'Không tìm thấy khóa học (course.yaml) trong thư mục này.',
  status: { new: '', passed: 'đã xong', failed: 'chưa đạt', done: 'đã đọc' } as Record<string, string>,
};

type Texts = typeof vi;

const ko: Texts = {
  lang: 'ko',
  check: '채점하기',
  checking: '채점하는 중…',
  preview: '미리보기',
  results: '결과',
  console: '콘솔',
  hints: '힌트',
  hintLevel: ['힌트 1: 방향', '힌트 2: 핵심', '힌트 3: 따라 치기'],
  hintLockedCheckFirst: '먼저 채점하기를 눌러 보세요.',
  hintLockedCheckAgain: '코드를 고친 뒤 채점하기를 한 번 더 눌러 보세요.',
  hintLockedPrevious: '앞 단계 힌트를 먼저 보세요.',
  hintNoneNeeded: '요구사항을 모두 통과해서 힌트가 필요 없어요.',
  hintNoL3: '이 과제에는 따라 치기가 없어요. 손을 들어 선생님을 불러 주세요.',
  hintTypeAlong: '이 코드를 직접 따라 쳐 보세요. 이 줄 바로 아래부터예요:',
  hintNoRule: '이 오류에 맞는 힌트가 아직 없어요. 손을 들어 선생님을 불러 주세요.',
  passed: '과제를 끝냈어요!',
  passedCount: '요구사항 {total}개 중 {n}개 통과',
  runtimeError: '코드를 실행하다 오류가 났어요',
  loopTooLong: '반복문이 너무 오래 돌아서 멈췄어요({line}번째 줄).',
  hardButton: '어려워요',
  hardNoted: '기록했어요. 그래도 어려우면 손을 들어 선생님께 물어보세요.',
  notRunYet: '채점하기를 누르면 결과가 여기에 나와요.',
  missingFile: '파일을 찾을 수 없어요: {path}',
  markDone: '다 읽었어요',
  done: '다 읽었어요 ✓',
  correct: '정답이에요!',
  wrong: '아니에요. 다시 골라 보세요.',
  next: '다음 →',
  openFile: '작업 파일 열기',
  reset: '처음부터 다시 하기',
  resetConfirm: '이 과제를 처음부터 다시 할까요? 이 과제에서 쓴 코드는 지워져요.',
  resetAll: '모두 지우기',
  resetAllConfirm: '이 강의의 진행 기록과 work 폴더의 작업 파일을 모두 지울까요? 되돌릴 수 없어요.',
  carryTitle: '앞 과제를 아직 끝내지 않았어요. 이 과제를 어떻게 시작할까요?',
  carryMine: '내 코드로 이어서 하기',
  carryFinished: '앞 과제를 끝낸 상태로 시작하기',
  noCourse: '이 폴더에서 강의(course.yaml)를 찾지 못했어요.',
  status: { new: '', passed: '완료', failed: '미통과', done: '읽음' },
};

const TEXTS: Record<string, Texts> = { vi, ko };

/** The current texts. Mutated in place by setLanguage, so modules can keep importing T. */
export const T: Texts = { ...vi };

export function setLanguage(lang: string): void {
  Object.assign(T, TEXTS[lang] ?? vi);
}
