// Swiper 웹 컴포넌트를 JSX에서 쓰려고 (swiper 14.3.0, `swiper/element/bundle`)
// 설정은 태그 속성(direction="vertical" · autoplay-delay …)으로
import type { DetailedHTMLProps, HTMLAttributes } from 'react'
import type { SwiperContainer, SwiperSlide } from 'swiper/element'

declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'swiper-container': DetailedHTMLProps<HTMLAttributes<SwiperContainer>, SwiperContainer> & { init?: string } & Record<string, unknown>
      'swiper-slide': DetailedHTMLProps<HTMLAttributes<SwiperSlide>, SwiperSlide>
    }
  }
}
