import type { Style } from '../api'
import HouseStyle from './HouseStyle'
import Section from './Section'
import StyleFields from './StyleFields'

interface Props {
  style: Style
  onChange: (style: Style) => void
  own: boolean
  onOwn: (own: boolean) => void
}

export default function StylePanel({ style, onChange, own, onOwn }: Props) {
  return (
    <Section title="Hoe de ondertitels eruitzien" intro="Wit met een donkere rand leest bijna altijd het best.">
      <HouseStyle own={own} what="zijn eigen ondertitels" onOwn={onOwn} />
      <StyleFields style={style} onChange={onChange} />
    </Section>
  )
}
