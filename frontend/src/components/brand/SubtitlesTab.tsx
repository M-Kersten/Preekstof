import type { Style } from '../../api'
import StyleFields from '../StyleFields'

interface Props {
  style: Style
  onChange: (style: Style) => void
}

/**
 * The house subtitles, without a clip in hand. Most people look for them under Instellingen
 * first; they used to be only in a clip, under Stijl, where you find them once you know.
 */
export default function SubtitlesTab({ style, onChange }: Props) {
  return (
    <>
      <p className="tab-intro">
        Zo zien de ondertitels eruit in elke nieuwe clip, en in clips die nog niet gemaakt zijn.
        Moet één clip er anders uitzien? Dat kan in die clip, onder Stijl.
      </p>
      <div className="subtitle-house">
        <StyleFields style={style} onChange={onChange} />
      </div>
    </>
  )
}
