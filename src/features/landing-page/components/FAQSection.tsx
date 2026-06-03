'use client'

import { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { ChevronDown, HelpCircle } from 'lucide-react'
import { usePublicSystemSettings } from '@/features/system-setting'
import { defaultFAQs } from '@/constant/global'

type FAQItem = {
  question: string
  answer: string
}

type SocialLinks = Record<string, string>

const SOCIAL_LINKS_FALLBACK = '{}'
const FAQ_SECTION_CLASS = 'py-20 px-4 sm:px-6 lg:px-8 relative'
const FAQ_CARD_CLASS = 'bg-slate-800/40 backdrop-blur-sm border border-slate-700/50 rounded-2xl overflow-hidden'
const SUPPORT_BUTTON_CLASS = 'bg-blue-500 hover:bg-blue-600 text-white px-6 py-3 rounded-xl font-semibold transition-colors'

function parseSocialLinks(input: unknown): SocialLinks {
  if (typeof input === 'object' && input !== null && !Array.isArray(input)) {
    return input as SocialLinks
  }

  if (typeof input !== 'string') {
    return {}
  }

  try {
    const parsed = JSON.parse(input) as unknown
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as SocialLinks
    }
  } catch {
  }

  return {}
}

function normalizeFAQs(input: unknown): FAQItem[] {
  if (!Array.isArray(input)) {
    return []
  }

  return input
    .map((item) => {
      if (!item || typeof item !== 'object') {
        return null
      }

      const faq = item as Record<string, unknown>
      const question = typeof faq.question === 'string' ? faq.question : ''
      const answer = typeof faq.answer === 'string' ? faq.answer : ''

      if (!question || !answer) {
        return null
      }

      return { question, answer }
    })
    .filter((item): item is FAQItem => Boolean(item))
}

function getSupportLink(socialLinks: SocialLinks): string | null {
  return socialLinks.telegram || socialLinks.whatsapp || socialLinks.email || null
}

export function FAQSection() {
  const { getSetting } = usePublicSystemSettings()
  const [openIndex, setOpenIndex] = useState<number | null>(0)

  const siteName = getSetting('site_name', 'RuncubesApps')
  const socialLinksRaw = getSetting('social_links', SOCIAL_LINKS_FALLBACK)
  const socialLinks = parseSocialLinks(socialLinksRaw)

  const defaultFaqList = defaultFAQs(siteName)
  const faqListRaw = getSetting('faq_list', defaultFaqList)
  const faqs = normalizeFAQs(faqListRaw)
  const supportLink = getSupportLink(socialLinks)

  const toggleFAQ = (index: number) => {
    setOpenIndex((current) => (current === index ? null : index))
  }

  return (
    <section id="faq" className={FAQ_SECTION_CLASS}>
      <div className="absolute inset-0">
        <div className="absolute top-1/3 right-0 w-72 h-72 bg-blue-500/5 rounded-full blur-3xl" />
        <div className="absolute bottom-1/3 left-0 w-72 h-72 bg-blue-500/5 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 max-w-4xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          viewport={{ once: true }}
          className="text-center mb-16"
        >
          <h2 className="text-3xl md:text-5xl font-bold text-white mb-6">
            <span className="bg-gradient-to-r from-blue-400 to-blue-500 bg-clip-text text-transparent">
              {getSetting('faq_title', 'Frequently Asked Questions')}
            </span>
          </h2>
          <p className="text-lg text-white/70 max-w-2xl mx-auto">
            {getSetting('faq_subtitle', 'Get answers to common questions about our platform')}
          </p>
        </motion.div>

        <div className="space-y-4">
          {faqs.map((faq, index) => (
            <motion.div
              key={index}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: index * 0.1 }}
              viewport={{ once: true }}
              className={FAQ_CARD_CLASS}
            >
              <button
                onClick={() => toggleFAQ(index)}
                className="w-full px-6 py-6 text-left flex items-center justify-between hover:bg-slate-800/60 transition-colors"
              >
                <div className="flex items-center gap-4">
                  <div className="bg-gradient-to-br from-blue-500 to-blue-500 w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0">
                    <HelpCircle className="w-5 h-5 text-white" />
                  </div>
                  <h3 className="text-lg font-semibold text-white pr-4">
                    {faq.question}
                  </h3>
                </div>
                <motion.div
                  animate={{ rotate: openIndex === index ? 180 : 0 }}
                  transition={{ duration: 0.2 }}
                  className="flex-shrink-0"
                >
                  <ChevronDown className="w-5 h-5 text-white/60" />
                </motion.div>
              </button>

              <AnimatePresence>
                {openIndex === index && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.3 }}
                    className="overflow-hidden"
                  >
                    <div className="px-6 pb-6 pl-20">
                      <p className="text-white/70 leading-relaxed">
                        {faq.answer}
                      </p>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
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
          <div className="bg-gradient-to-r from-slate-800/60 to-slate-700/60 backdrop-blur-sm border border-slate-600/50 rounded-2xl p-8">
            <h3 className="text-xl font-bold text-white mb-4">
              Still Have Questions?
            </h3>
            <p className="text-white/70 mb-6">
              Our support team is here to help you 24/7. Get in touch and we&apos;ll respond within minutes.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              {supportLink ? (
                <motion.a
                  href={supportLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  className={`${SUPPORT_BUTTON_CLASS} inline-block`}
                >
                  Contact Support
                </motion.a>
              ) : (
                <motion.button
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                  className={SUPPORT_BUTTON_CLASS}
                  disabled
                >
                  Contact Support
                </motion.button>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  )
}
