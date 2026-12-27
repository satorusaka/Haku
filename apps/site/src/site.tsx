import { useState } from 'react'
import { defaultLook } from './haku'
import { Hero } from './hero'
import { Intro, Nav, Rest } from './sections'

export function Site() {
  const [look, setLook] = useState(defaultLook)
  return (
    <>
      <Nav />
      <Hero look={look} setLook={setLook}>
        <Intro />
      </Hero>
      <Rest look={look} />
    </>
  )
}
