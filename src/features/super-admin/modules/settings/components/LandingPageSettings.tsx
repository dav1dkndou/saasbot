'use client'

import { useState } from 'react'
import { Plus, Trash2, Edit3, Globe, MessageSquare, HelpCircle } from 'lucide-react'

type SectionId = 'hero' | 'features' | 'howItWorks' | 'testimonials' | 'faq' | 'metadata'
type DynamicItem = Record<string, unknown>
type FeatureItem = { title?: string; description?: string; icon?: string }
type StepItem = { title?: string; description?: string; details?: string; icon?: string }
type TestimonialItem = { name?: string; company?: string; quote?: string; rating?: number }
type FaqItem = { question?: string; answer?: string }

interface LandingPageSettingsProps {
  settings: Record<string, unknown>
  onFormChange: (key: string, value: unknown) => void
  formData: Record<string, unknown>
}

export function LandingPageSettings({ settings, onFormChange, formData }: LandingPageSettingsProps) {
  const [activeSection, setActiveSection] = useState<SectionId>('hero')

  const sections = [
    { id: 'hero', label: 'Hero Section', icon: '' },
    { id: 'features', label: 'Features', icon: '' },
    { id: 'howItWorks', label: 'How It Works', icon: '' },
    { id: 'testimonials', label: 'Testimonials', icon: '' },
    { id: 'faq', label: 'FAQ', icon: '' },
    { id: 'metadata', label: 'SEO & Metadata', icon: '' }
  ] as const

  function getSetting<T>(key: string, defaultValue: T): T {
    if (formData[key] !== undefined) {
      return formData[key] as T
    }

    if (settings[key] !== undefined) {
      return settings[key] as T
    }

    return defaultValue
  }

  const handleArrayChange = (key: string, index: number, field: string, value: unknown) => {
    const currentArray = getSetting<DynamicItem[]>(key, [])
    const newArray = [...currentArray]
    if (!newArray[index]) newArray[index] = {}
    newArray[index][field] = value
    onFormChange(key, newArray)
  }

  const addArrayItem = (key: string, defaultItem: Record<string, unknown>) => {
    const currentArray = getSetting<DynamicItem[]>(key, [])
    onFormChange(key, [...currentArray, defaultItem])
  }

  const removeArrayItem = (key: string, index: number) => {
    const currentArray = getSetting<DynamicItem[]>(key, [])
    const newArray = currentArray.filter((_, i) => i !== index)
    onFormChange(key, newArray)
  }

  const renderHeroSection = () => (
    <div className="space-y-6">
      <div className="bg-slate-800/50 rounded-xl p-6 border border-slate-700/50">
        <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
          <Edit3 className="w-5 h-5" />
          Hero Content
        </h3>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">
              Hero Title (Main Heading)
            </label>
            <input
              type="text"
              value={getSetting('hero_title', 'From Zero to Hero')}
              onChange={(e) => onFormChange('hero_title', e.target.value)}
              className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
              placeholder="Enter main hero title"
              maxLength={100}
            />
            <p className="text-xs text-slate-400 mt-1">
              {getSetting('hero_title', 'From Zero to Hero').length}/100 characters
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">
              Hero Subtitle
            </label>
            <input
              type="text"
              value={getSetting('hero_subtitle', 'Transform Your Business with TeleBot Automation')}
              onChange={(e) => onFormChange('hero_subtitle', e.target.value)}
              className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
              placeholder="Enter hero subtitle"
              maxLength={150}
            />
            <p className="text-xs text-slate-400 mt-1">
              {getSetting('hero_subtitle', 'Transform Your Business with TeleBot Automation').length}/150 characters
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">
              Hero Description
            </label>
            <textarea
              value={getSetting('hero_description', 'Automate your entire e-commerce workflow with intelligent Telegram bots. Increase sales by 300% with proven automation strategies.')}
              onChange={(e) => onFormChange('hero_description', e.target.value)}
              className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
              placeholder="Enter hero description"
              rows={4}
              maxLength={500}
            />
            <p className="text-xs text-slate-400 mt-1">
              {getSetting('hero_description', 'Automate your entire e-commerce workflow with intelligent Telegram bots. Increase sales by 300% with proven automation strategies.').length}/500 characters
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Primary CTA Button Text
              </label>
              <input
                type="text"
                value={getSetting('hero_cta_primary', 'Get Started')}
                onChange={(e) => onFormChange('hero_cta_primary', e.target.value)}
                className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                placeholder="Primary button text"
                maxLength={30}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Secondary CTA Button Text
              </label>
              <input
                type="text"
                value={getSetting('hero_cta_secondary', 'Watch Demo')}
                onChange={(e) => onFormChange('hero_cta_secondary', e.target.value)}
                className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                placeholder="Secondary button text"
                maxLength={30}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )

  const renderFeaturesSection = () => {
    const featuresFromSettings = getSetting<FeatureItem[]>('features_list', [
      {
        title: " AI Bot Telegram",
        description: "Bot pintar yang memahami pertanyaan customer dan memberikan respon otomatis 24/7",
        icon: "Bot"
      }
    ])
    const features = Array.isArray(featuresFromSettings) ? featuresFromSettings : [
      {
        title: " AI Bot Telegram",
        description: "Bot pintar yang memahami pertanyaan customer dan memberikan respon otomatis 24/7",
        icon: "Bot"
      }
    ]

    return (
      <div className="space-y-6">
        <div className="bg-slate-800/50 rounded-xl p-6 border border-slate-700/50">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-white flex items-center gap-2">
              <Edit3 className="w-5 h-5" />
              Features Section
            </h3>
            <button
              onClick={() => addArrayItem('features_list', { title: '', description: '', icon: 'Star' })}
              className="px-3 py-2 bg-blue-500/20 text-blue-400 rounded-lg hover:bg-blue-500/30 transition-colors flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Add Feature
            </button>
          </div>

          <div className="space-y-4 mb-6">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Section Title
              </label>
              <input
                type="text"
                value={getSetting('features_title', 'Powerful Features')}
                onChange={(e) => onFormChange('features_title', e.target.value)}
                className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                placeholder="Features section title"
                maxLength={100}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Section Subtitle
              </label>
              <input
                type="text"
                value={getSetting('features_subtitle', 'Everything you need to automate your business')}
                onChange={(e) => onFormChange('features_subtitle', e.target.value)}
                className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                placeholder="Features section subtitle"
                maxLength={200}
              />
            </div>
          </div>

          <div className="space-y-4">
            {features.map((feature, index: number) => (
              <div key={index} className="bg-slate-900/50 rounded-lg p-4 border border-slate-600/50">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-white font-medium">Feature {index + 1}</h4>
                  <button
                    onClick={() => removeArrayItem('features_list', index)}
                    className="p-1 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Title</label>
                    <input
                      type="text"
                      value={feature.title || ''}
                      onChange={(e) => handleArrayChange('features_list', index, 'title', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded text-white text-sm"
                      placeholder="Feature title"
                      maxLength={50}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Icon</label>
                    <select
                      value={feature.icon || 'Star'}
                      onChange={(e) => handleArrayChange('features_list', index, 'icon', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded text-white text-sm"
                    >
                      <option value="Bot"> Bot</option>
                      <option value="Zap"> Zap</option>
                      <option value="ShoppingCart"> Shopping Cart</option>
                      <option value="CreditCard"> Credit Card</option>
                      <option value="MessageSquare"> Message</option>
                      <option value="BarChart3"> Chart</option>
                      <option value="Shield"> Shield</option>
                      <option value="Clock"> Clock</option>
                      <option value="Users"> Users</option>
                    </select>
                  </div>
                </div>

                <div className="mt-3">
                  <label className="block text-xs text-slate-400 mb-1">Description</label>
                  <textarea
                    value={feature.description || ''}
                    onChange={(e) => handleArrayChange('features_list', index, 'description', e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded text-white text-sm"
                    placeholder="Feature description"
                    rows={2}
                    maxLength={200}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="bg-slate-800/50 rounded-xl p-4 border border-slate-700/50">
        <div className="flex flex-wrap gap-2">
          {sections.map((section) => (
            <button
              key={section.id}
              onClick={() => setActiveSection(section.id)}
              className={`px-4 py-2 rounded-lg font-medium transition-all ${activeSection === section.id
                  ? 'bg-blue-500 text-white'
                  : 'bg-slate-700/50 text-slate-300 hover:bg-slate-600/50'
                }`}
            >
              {section.icon} {section.label}
            </button>
          ))}
        </div>
      </div>

      {activeSection === 'hero' && renderHeroSection()}
      {activeSection === 'features' && renderFeaturesSection()}
      {activeSection === 'howItWorks' && renderHowItWorksSection()}
      {activeSection === 'testimonials' && renderTestimonialsSection()}
      {activeSection === 'faq' && renderFAQSection()}
      {activeSection === 'metadata' && renderMetadataSection()}
    </div>
  )

  function renderHowItWorksSection() {
    const steps = getSetting<StepItem[]>('how_it_works_steps', [
      {
        title: "1 Daftar & Setup",
        description: "Buat akun dan hubungkan bot Telegram Anda dalam 5 menit",
        details: "• Registrasi gratis\n• Verifikasi instant\n• Setup wizard otomatis",
        icon: "UserPlus"
      }
    ])

    return (
      <div className="space-y-6">
        <div className="bg-slate-800/50 rounded-xl p-6 border border-slate-700/50">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-white flex items-center gap-2">
              <Edit3 className="w-5 h-5" />
              How It Works Section
            </h3>
            <button
              onClick={() => addArrayItem('how_it_works_steps', { title: '', description: '', details: '', icon: 'Settings' })}
              className="px-3 py-2 bg-blue-500/20 text-blue-400 rounded-lg hover:bg-blue-500/30 transition-colors flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Add Step
            </button>
          </div>

          <div className="space-y-4 mb-6">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Section Title
              </label>
              <input
                type="text"
                value={getSetting('how_it_works_title', 'How It Works')}
                onChange={(e) => onFormChange('how_it_works_title', e.target.value)}
                className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                placeholder="How it works section title"
                maxLength={100}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Section Subtitle
              </label>
              <input
                type="text"
                value={getSetting('how_it_works_subtitle', 'Get started in 4 simple steps')}
                onChange={(e) => onFormChange('how_it_works_subtitle', e.target.value)}
                className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                placeholder="How it works section subtitle"
                maxLength={200}
              />
            </div>
          </div>

          <div className="space-y-4">
            {steps.map((step, index: number) => (
              <div key={index} className="bg-slate-900/50 rounded-lg p-4 border border-slate-600/50">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-white font-medium">Step {index + 1}</h4>
                  <button
                    onClick={() => removeArrayItem('how_it_works_steps', index)}
                    className="p-1 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Title</label>
                    <input
                      type="text"
                      value={step.title || ''}
                      onChange={(e) => handleArrayChange('how_it_works_steps', index, 'title', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded text-white text-sm"
                      placeholder="Step title"
                      maxLength={50}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Icon</label>
                    <select
                      value={step.icon || 'Settings'}
                      onChange={(e) => handleArrayChange('how_it_works_steps', index, 'icon', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded text-white text-sm"
                    >
                      <option value="UserPlus"> User Plus</option>
                      <option value="Settings"> Settings</option>
                      <option value="Zap"> Zap</option>
                      <option value="TrendingUp"> Trending Up</option>
                      <option value="CheckCircle"> Check Circle</option>
                      <option value="Play"> Play</option>
                    </select>
                  </div>
                </div>

                <div className="mb-3">
                  <label className="block text-xs text-slate-400 mb-1">Description</label>
                  <textarea
                    value={step.description || ''}
                    onChange={(e) => handleArrayChange('how_it_works_steps', index, 'description', e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded text-white text-sm"
                    placeholder="Step description"
                    rows={2}
                    maxLength={200}
                  />
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Details (bullet points)</label>
                  <textarea
                    value={step.details || ''}
                    onChange={(e) => handleArrayChange('how_it_works_steps', index, 'details', e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded text-white text-sm"
                    placeholder="• Point 1&#10;• Point 2&#10;• Point 3"
                    rows={3}
                    maxLength={300}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  function renderTestimonialsSection() {
    const testimonials = getSetting<TestimonialItem[]>('testimonials_list', [
      {
        name: "John Doe",
        company: "Tech Startup",
        quote: "This platform transformed our business completely!",
        rating: 5
      }
    ])

    return (
      <div className="space-y-6">
        <div className="bg-slate-800/50 rounded-xl p-6 border border-slate-700/50">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-white flex items-center gap-2">
              <MessageSquare className="w-5 h-5" />
              Testimonials Section
            </h3>
            <button
              onClick={() => addArrayItem('testimonials_list', { name: '', company: '', quote: '', rating: 5 })}
              className="px-3 py-2 bg-blue-500/20 text-blue-400 rounded-lg hover:bg-blue-500/30 transition-colors flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Add Testimonial
            </button>
          </div>

          <div className="space-y-4 mb-6">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Section Title
              </label>
              <input
                type="text"
                value={getSetting('testimonials_title', 'What Our Customers Say')}
                onChange={(e) => onFormChange('testimonials_title', e.target.value)}
                className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                placeholder="Testimonials section title"
                maxLength={100}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Section Subtitle
              </label>
              <input
                type="text"
                value={getSetting('testimonials_subtitle', 'Join thousands of satisfied customers')}
                onChange={(e) => onFormChange('testimonials_subtitle', e.target.value)}
                className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                placeholder="Testimonials section subtitle"
                maxLength={200}
              />
            </div>
          </div>

          <div className="space-y-4">
            {testimonials.map((testimonial, index: number) => (
              <div key={index} className="bg-slate-900/50 rounded-lg p-4 border border-slate-600/50">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-white font-medium">Testimonial {index + 1}</h4>
                  <button
                    onClick={() => removeArrayItem('testimonials_list', index)}
                    className="p-1 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Customer Name</label>
                    <input
                      type="text"
                      value={testimonial.name || ''}
                      onChange={(e) => handleArrayChange('testimonials_list', index, 'name', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded text-white text-sm"
                      placeholder="Customer name"
                      maxLength={50}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Company</label>
                    <input
                      type="text"
                      value={testimonial.company || ''}
                      onChange={(e) => handleArrayChange('testimonials_list', index, 'company', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded text-white text-sm"
                      placeholder="Company name"
                      maxLength={50}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Rating</label>
                    <select
                      value={testimonial.rating || 5}
                      onChange={(e) => handleArrayChange('testimonials_list', index, 'rating', Number.parseInt(e.target.value, 10))}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded text-white text-sm"
                    >
                      <option value={5}> (5 stars)</option>
                      <option value={4}> (4 stars)</option>
                      <option value={3}> (3 stars)</option>
                      <option value={2}> (2 stars)</option>
                      <option value={1}> (1 star)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs text-slate-400 mb-1">Quote/Review</label>
                  <textarea
                    value={testimonial.quote || ''}
                    onChange={(e) => handleArrayChange('testimonials_list', index, 'quote', e.target.value)}
                    className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded text-white text-sm"
                    placeholder="Customer testimonial quote"
                    rows={3}
                    maxLength={500}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  function renderFAQSection() {
    const faqs = getSetting<FaqItem[]>('faq_list', [
      {
        question: "How does the bot work?",
        answer: "Our bot uses advanced AI to automatically handle customer inquiries and process orders 24/7."
      }
    ])

    return (
      <div className="space-y-6">
        <div className="bg-slate-800/50 rounded-xl p-6 border border-slate-700/50">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-white flex items-center gap-2">
              <HelpCircle className="w-5 h-5" />
              FAQ Section
            </h3>
            <button
              onClick={() => addArrayItem('faq_list', { question: '', answer: '' })}
              className="px-3 py-2 bg-blue-500/20 text-blue-400 rounded-lg hover:bg-blue-500/30 transition-colors flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Add FAQ
            </button>
          </div>

          <div className="space-y-4 mb-6">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Section Title
              </label>
              <input
                type="text"
                value={getSetting('faq_title', 'Frequently Asked Questions')}
                onChange={(e) => onFormChange('faq_title', e.target.value)}
                className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                placeholder="FAQ section title"
                maxLength={100}
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Section Subtitle
              </label>
              <input
                type="text"
                value={getSetting('faq_subtitle', 'Get answers to common questions')}
                onChange={(e) => onFormChange('faq_subtitle', e.target.value)}
                className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                placeholder="FAQ section subtitle"
                maxLength={200}
              />
            </div>
          </div>

          <div className="space-y-4">
            {faqs.map((faq, index: number) => (
              <div key={index} className="bg-slate-900/50 rounded-lg p-4 border border-slate-600/50">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-white font-medium">FAQ {index + 1}</h4>
                  <button
                    onClick={() => removeArrayItem('faq_list', index)}
                    className="p-1 text-red-400 hover:text-red-300 hover:bg-red-500/10 rounded"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Question</label>
                    <input
                      type="text"
                      value={faq.question || ''}
                      onChange={(e) => handleArrayChange('faq_list', index, 'question', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded text-white text-sm"
                      placeholder="FAQ question"
                      maxLength={200}
                    />
                  </div>

                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Answer</label>
                    <textarea
                      value={faq.answer || ''}
                      onChange={(e) => handleArrayChange('faq_list', index, 'answer', e.target.value)}
                      className="w-full px-3 py-2 bg-slate-800 border border-slate-600 rounded text-white text-sm"
                      placeholder="FAQ answer"
                      rows={3}
                      maxLength={1000}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    )
  }

  function renderMetadataSection() {
    return (
      <div className="space-y-6">
        <div className="bg-slate-800/50 rounded-xl p-6 border border-slate-700/50">
          <h3 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
            <Globe className="w-5 h-5" />
            SEO & Metadata
          </h3>

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Page Title (HTML Title Tag)
              </label>
              <input
                type="text"
                value={getSetting('meta_title', 'RuncubesApps - Automate Your Business with Telegram Bots')}
                onChange={(e) => onFormChange('meta_title', e.target.value)}
                className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                placeholder="Page title for SEO"
                maxLength={60}
              />
              <p className="text-xs text-slate-400 mt-1">
                {getSetting('meta_title', 'RuncubesApps - Automate Your Business with Telegram Bots').length}/60 characters (optimal for SEO)
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Meta Description
              </label>
              <textarea
                value={getSetting('meta_description', 'Automate your e-commerce business with intelligent Telegram bots. Increase sales by 300% with proven automation strategies. Start your free trial today!')}
                onChange={(e) => onFormChange('meta_description', e.target.value)}
                className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                placeholder="Meta description for search engines"
                rows={3}
                maxLength={160}
              />
              <p className="text-xs text-slate-400 mt-1">
                {getSetting('meta_description', 'Automate your e-commerce business with intelligent Telegram bots. Increase sales by 300% with proven automation strategies. Start your free trial today!').length}/160 characters (optimal for SEO)
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Meta Keywords (comma separated)
              </label>
              <input
                type="text"
                value={getSetting('meta_keywords', 'telegram bot, e-commerce automation, chatbot, online store, digital marketing')}
                onChange={(e) => onFormChange('meta_keywords', e.target.value)}
                className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                placeholder="keyword1, keyword2, keyword3"
                maxLength={200}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  Open Graph Title
                </label>
                <input
                  type="text"
                  value={getSetting('og_title', 'RuncubesApps - Automate Your Business')}
                  onChange={(e) => onFormChange('og_title', e.target.value)}
                  className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                  placeholder="Title for social media sharing"
                  maxLength={60}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-300 mb-2">
                  Open Graph Image URL
                </label>
                <input
                  type="url"
                  value={getSetting('og_image', '')}
                  onChange={(e) => onFormChange('og_image', e.target.value)}
                  className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                  placeholder="https://example.com/image.jpg"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Open Graph Description
              </label>
              <textarea
                value={getSetting('og_description', 'Automate your e-commerce business with intelligent Telegram bots. Increase sales by 300% with proven automation strategies.')}
                onChange={(e) => onFormChange('og_description', e.target.value)}
                className="w-full px-4 py-3 bg-slate-900/50 border border-slate-600 rounded-lg text-white placeholder-slate-400 focus:border-blue-500 focus:outline-none"
                placeholder="Description for social media sharing"
                rows={3}
                maxLength={200}
              />
            </div>
          </div>
        </div>
      </div>
    )
  }
}
