import type { ConfettiBurstProps } from '@/types/cardDetail'
import { isSystemReducedMotionPreferred } from '@/utils/cardHelpers'

const confettiPieceIds = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10']

export const ConfettiBurst = ({ active, reduceMotion }: ConfettiBurstProps) => {
  if (!active || reduceMotion || isSystemReducedMotionPreferred()) {
    return null
  }

  return (
    <span className="tk-confetti-burst" aria-hidden="true" data-testid="card-confetti-burst">
      {confettiPieceIds.map(pieceId => (
        <span
          key={pieceId}
          className={`tk-confetti-burst__piece tk-confetti-burst__piece--${pieceId}`}
        />
      ))}
    </span>
  )
}
