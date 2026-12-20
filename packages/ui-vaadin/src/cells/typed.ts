// 입력 칸은 슬롯에 든 진짜 <input> · <textarea>다 → input 사건의 target이 그것이다
export const typed = (e: { target: EventTarget | null }) => (e.target as HTMLInputElement | HTMLTextAreaElement).value
