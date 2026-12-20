import { checkMessagesFile, type MessagesFile, type PersonaMessage } from '@schemas/persona-schema'

// <id>.messages.json → 메시지 목록. 모양이 틀리면 바로 알린다 (schema:check와 같은 검사, 조용히 빈 줄이 되지 않게)
export function messagesFrom(raw: unknown, where: string): PersonaMessage[] {
  const errors = checkMessagesFile(raw, where)
  if (errors.length) throw new Error(`껍데기 스키마 문제 (pnpm schema:check):\n${errors.join('\n')}`)
  return (raw as MessagesFile).messages
}
