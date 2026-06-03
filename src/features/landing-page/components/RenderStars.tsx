import { Star } from 'lucide-react'

const MAX_STARS = 5
const STAR_BASE_CLASS = 'w-4 h-4'
const STAR_ACTIVE_CLASS = 'text-yellow-400 fill-current'
const STAR_INACTIVE_CLASS = 'text-gray-400'

const normalizeRating = (rating: number) => {
    if (!Number.isFinite(rating)) {
        return 0
    }

    return Math.min(MAX_STARS, Math.max(0, Math.floor(rating)))
}

export const renderStars = (rating: number) => {
    const normalizedRating = normalizeRating(rating)

    return Array.from({ length: MAX_STARS }, (_, index) => {
        const isActive = index < normalizedRating

        return (
            <Star
                key={index}
                className={`${STAR_BASE_CLASS} ${isActive ? STAR_ACTIVE_CLASS : STAR_INACTIVE_CLASS}`}
            />
        )
    })
}