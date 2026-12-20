import { getJson } from '@madeleine/foundry/api'
import type { BookList } from '../model/types'

export const getBooks = () => getJson<BookList>('/api/books')
