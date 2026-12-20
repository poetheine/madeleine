import { DatePicker } from '@vaadin/react-components/DatePicker.js'
import { Grid } from '@vaadin/react-components/Grid.js'
import { GridColumn } from '@vaadin/react-components/GridColumn.js'
import { Select } from '@vaadin/react-components/Select.js'
import { createElement as h, Fragment } from 'react'
import { createRoot } from 'react-dom/client'

// 부품 셋(표 · 고르기 · 날짜)만 띄운 작은 페이지. 자료는 지어낸 것
createRoot(document.getElementById('root')!).render(
  h(
    Fragment,
    null,
    h(Grid, { items: [{ name: '첫째' }, { name: '둘째' }] }, h(GridColumn, { path: 'name', header: '이름' })),
    h(Select, { label: '고르기', items: [{ label: '하나', value: '1' }, { label: '둘', value: '2' }] }),
    h(DatePicker, { label: '날짜' }),
  ),
)
