import './home-data'
import { useState } from 'react'
import { defaultLook } from './haku'
import { Nav } from './frame'
import { Hero } from './hero'
import { Intro, Rest } from './sections'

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
