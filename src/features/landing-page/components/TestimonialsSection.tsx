'use client'

import { motion } from 'framer-motion'
import { Quote } from 'lucide-react'
import { usePublicSystemSettings } from '@/features/system-setting'
import { defaultTestimonials } from '@/constant/global'
import Link from 'next/link'
import { renderStars } from './RenderStars'

type TestimonialItem = {
  name: string
  company: string
  quote: string
  rating: number
}

const TESTIMONIAL_CARD_CLASS = 'group bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-3xl p-6 hover:bg-slate-800/60 transition-all duration-300'
const CTA_BUTTON_CLASS = 'bg-gradient-to-r from-blue-500 to-blue-600 text-white px-8 py-4 rounded-2xl font-semibold text-lg shadow-lg hover:shadow-xl transition-all duration-300'

const isTestimonialItem = (value: unknown): value is TestimonialItem => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }

  const candidate = value as Record<string, unknown>
  return (
    typeof candidate.name === 'string' &&
    typeof candidate.company === 'string' &&
    typeof candidate.quote === 'string'
  )
}

const normalizeRating = (rating: unknown) => {
  if (typeof rating !== 'number' || !Number.isFinite(rating)) {
    return 5
  }

  return Math.min(5, Math.max(0, Math.round(rating)))
}

const normalizeTestimonials = (value: unknown): TestimonialItem[] => {
  if (!Array.isArray(value)) {
    return defaultTestimonials.map(item => ({
      ...item,
      rating: normalizeRating(item.rating)
    }))
  }

  const normalized = value
    .filter(isTestimonialItem)
    .map(item => ({
      name: item.name,
      company: item.company,
      quote: item.quote,
      rating: normalizeRating((item as Record<string, unknown>).rating)
    }))

  if (normalized.length > 0) {
    return normalized
  }

  return defaultTestimonials.map(item => ({
    ...item,
    rating: normalizeRating(item.rating)
  }))
}

export function TestimonialsSection() {
  const { getSetting } = usePublicSystemSettings()
  const testimonials = normalizeTestimonials(getSetting('testimonials_list', defaultTestimonials))
  const title = getSetting('testimonials_title', 'What Our Customers Say')
  const subtitle = getSetting('testimonials_subtitle', 'Join thousands of satisfied customers who have transformed their business')

  return (
    <section id="testimonials" className="py-20 px-4 sm:px-6 lg:px-8 relative">
      <div className="absolute inset-0">
        <div className="absolute top-1/4 left-1/4 w-80 h-80 bg-purple-500/10 rounded-full blur-3xl" />
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          viewport={{ once: true }}
          className="text-center mb-16"
        >
          <h2 className="text-3xl md:text-5xl font-bold text-white mb-6">
            <span className="bg-gradient-to-r from-blue-400 to-blue-300 bg-clip-text text-transparent">
              {title}
            </span>
          </h2>
          <p className="text-lg text-white/70 max-w-2xl mx-auto">
            {subtitle}
          </p>
        </motion.div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {testimonials.map((testimonial, index) => (
            <motion.div
              key={`${testimonial.name}-${index}`}
              initial={{ opacity: 0, y: 30 }}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: index * 0.1 }}
              viewport={{ once: true }}
              whileHover={{ scale: 1.02 }}
              className={TESTIMONIAL_CARD_CLASS}
            >
              <div className="flex justify-between items-start mb-4">
                <Quote className="w-8 h-8 text-blue-400/60" />
                <div className="flex gap-1">
                  {renderStars(testimonial.rating)}
                </div>
              </div>

              <blockquote className="text-white/80 mb-6 leading-relaxed group-hover:text-white transition-colors">
                {`\u201C${testimonial.quote}\u201D`}
              </blockquote>

              <div className="border-t border-slate-700/50 pt-4">
                <div className="font-semibold text-white group-hover:text-blue-300 transition-colors">
                  {testimonial.name}
                </div>
                <div className="text-sm text-white/60 group-hover:text-white/80 transition-colors">
                  {testimonial.company}
                </div>
              </div>
            </motion.div>
          ))}
        </div>

        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.3 }}
          viewport={{ once: true }}
          className="text-center mt-16"
        >
          <div className="bg-gradient-to-r from-blue-500/20 to-blue-500/20 backdrop-blur-sm border border-blue-500/30 rounded-2xl p-8">
            <h3 className="text-2xl font-bold text-white mb-4">
              Ready to Join Them?
            </h3>
            <p className="text-white/70 mb-6 max-w-2xl mx-auto">
              Start your journey to automated success today. Join thousands of entrepreneurs who have transformed their business with our platform.
            </p>
            <Link href="/auth/register">
              <motion.button
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
                className={CTA_BUTTON_CLASS}
              >
                Start Your Free Trial
              </motion.button>
            </Link>
          </div>
        </motion.div>
      </div>
    </section>
  )
}
