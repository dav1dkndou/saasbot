'use client';

import { motion } from 'framer-motion';
import Image from 'next/image';
import { usePublicSystemSettings } from '@/features/system-setting';
import { footerIcons, defaultSocialLinks, defaultFooterLinks } from '@/constant/global';
import { Lock, Star, Trophy, type LucideIcon, Zap } from 'lucide-react';

type FooterFeature = {
  icon: LucideIcon;
  title: string;
  desc: string;
};

type FooterLinkItem = {
  name: string;
  href: string;
};

type FooterLinksMap = Record<string, FooterLinkItem[]>;

const FOOTER_FEATURES: FooterFeature[] = [
  {
    icon: Trophy,
    title: 'Award Winner',
    desc: 'SaaS Indonesia 2024'
  },
  {
    icon: Lock,
    title: 'Secure',
    desc: 'ISO 27001 Certified'
  },
  {
    icon: Star,
    title: 'Rated',
    desc: '4.9/5 by Users'
  },
  {
    icon: Zap,
    title: 'Fast',
    desc: '99.9% Uptime SLA'
  }
];

const CONTACT_ITEMS = [
  { iconKey: 'Mail', settingKey: 'footer_contact_email' },
  { iconKey: 'Phone', settingKey: 'footer_contact_phone' },
  { iconKey: 'MapPin', settingKey: 'footer_contact_address' }
] as const;

const BASE_SOCIAL_CLASS = 'bg-white/10 backdrop-blur-sm border border-white/20 rounded-full p-3 text-white/70 transition-all duration-300 hover:bg-white/20';

const toStringRecord = (value: unknown): Record<string, string> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }

  return Object.entries(value).reduce<Record<string, string>>((acc, [key, item]) => {
    if (typeof item === 'string' && item.trim().length > 0) {
      acc[key.toLowerCase()] = item;
    }

    return acc;
  }, {});
};

const isFooterLinkItem = (value: unknown): value is FooterLinkItem => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }

  const candidate = value as Record<string, unknown>;
  return typeof candidate.name === 'string' && typeof candidate.href === 'string';
};

const normalizeFooterLinks = (value: unknown): FooterLinksMap => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return defaultFooterLinks;
  }

  const normalized = Object.entries(value).reduce<FooterLinksMap>((acc, [category, links]) => {
    if (!Array.isArray(links)) {
      return acc;
    }

    const validLinks = links.filter(isFooterLinkItem);
    if (validLinks.length > 0) {
      acc[category] = validLinks;
    }

    return acc;
  }, {});

  return Object.keys(normalized).length > 0 ? normalized : defaultFooterLinks;
};

export function Footer() {
  const { getSetting } = usePublicSystemSettings();
  const getStringSetting = (key: string, fallback = '') => {
    const value = getSetting(key, fallback);
    return typeof value === 'string' ? value : fallback;
  };

  const getOptionalStringSetting = (key: string) => {
    const value = getSetting(key);
    return typeof value === 'string' && value.trim().length > 0 ? value : null;
  };

  const logoSrc = getStringSetting('navbar_logo') || getStringSetting('sidebar_logo');
  const siteName = getStringSetting('site_name', 'RuncubesApps');
  const footerDescription = getStringSetting(
    'footer_description',
    'Platform automasi toko digital terdepan di Indonesia. Membantu 10,000+ entrepreneur mengotomatisasi bisnis mereka dengan bot Telegram yang powerful.'
  );
  const footerCopyright = getStringSetting(
    'footer_copyright',
    '© 2024 RuncubesApps. All rights reserved. Made with in Indonesia'
  );

  const socialLinksMap = toStringRecord(getSetting('social_links', {}));
  const socialLinks = defaultSocialLinks.map(link => ({
    ...link,
    href: socialLinksMap[link.label.toLowerCase()] ?? link.href
  }));

  const footerLinks = normalizeFooterLinks(getSetting('footer_links', {}));
  const BotIcon = footerIcons.Bot;

  return (
    <footer className="relative bg-gradient-to-t from-black to-slate-900 pt-20 pb-8">
      <div className="absolute inset-0">
        <div className="absolute top-0 left-1/4 w-64 h-64 bg-purple-500/5 rounded-full blur-3xl" />
        <div className="absolute top-0 right-1/4 w-64 h-64 bg-pink-500/5 rounded-full blur-3xl" />
      </div>

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-8 mb-16">
          <div className="lg:col-span-2">
            <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} viewport={{ once: true }}>
              <div className="flex items-center space-x-2 mb-6">
                {logoSrc ? (
                  <div className="relative h-8 w-8">
                    <Image
                      src={logoSrc}
                      alt="Logo"
                      width={32}
                      height={32}
                      className="object-contain"
                      onError={e => {
                        e.currentTarget.style.display = 'none';
                        e.currentTarget.nextElementSibling?.classList.remove('hidden');
                      }}
                    />
                  </div>
                ) : null}
                <BotIcon className={`h-8 w-8 text-blue-400 ${logoSrc ? 'hidden' : ''}`} />
                <span className="text-2xl font-bold text-white">{siteName}</span>
              </div>
              <p className="text-white/70 mb-6 leading-relaxed">{footerDescription}</p>

              <div className="space-y-3 mb-6">
                {CONTACT_ITEMS.map(item => {
                  const value = getOptionalStringSetting(item.settingKey);
                  if (!value) {
                    return null;
                  }

                  const Icon = footerIcons[item.iconKey];
                  return (
                    <div key={item.settingKey} className="flex items-center gap-3 text-white/70">
                      <Icon className="w-4 h-4 text-blue-400" />
                      <span>{value}</span>
                    </div>
                  );
                })}
              </div>

              <div className="flex space-x-4">
                {socialLinks.map(social => {
                  const Icon = footerIcons[social.iconKey];
                  return (
                    <motion.a key={social.label} href={social.href} whileHover={{ scale: 1.2 }} whileTap={{ scale: 0.9 }} className={`${BASE_SOCIAL_CLASS} ${social.color}`} aria-label={social.label}>
                      <Icon className="w-5 h-5" />
                    </motion.a>
                  );
                })}
              </div>
            </motion.div>
          </div>

          {Object.entries(footerLinks).map(([category, links], categoryIndex) => (
            <motion.div key={category} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: categoryIndex * 0.1 }} viewport={{ once: true }}>
              <h3 className="font-semibold text-white mb-4 ">{category}</h3>
              <ul className="space-y-3">
                {links.map(link => (
                  <li key={`${category}-${link.name}`}>
                    <a href={link.href} className="text-white/70 hover:text-blue-300 transition-colors duration-200">
                      {link.name}
                    </a>
                  </li>
                ))}
              </ul>
            </motion.div>
          ))}
        </div>

        <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} viewport={{ once: true }} className="grid grid-cols-2 md:grid-cols-4 gap-8 mb-16">
          {FOOTER_FEATURES.map((item, index) => {
            const Icon = item.icon;
            return (
              <div key={index} className="text-center">
                <Icon className="w-8 h-8 mb-2 text-yellow-500 mx-auto" />
                <div className="text-white font-semibold">{item.title}</div>
                <div className="text-white/60 text-sm">{item.desc}</div>
              </div>
            );
          })}
        </motion.div>

        <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} transition={{ duration: 0.6 }} viewport={{ once: true }} className="border-t border-white/10 pt-8">
          <div className="flex flex-col md:flex-row justify-between items-center gap-4">
            <div className="text-white/60 text-sm">{footerCopyright}</div>
            <div className="flex flex-wrap gap-6 text-sm text-white/60">
              <a href="/privacy" className="hover:text-white transition-colors">
                Privacy Policy
              </a>
              <a href="/terms" className="hover:text-white transition-colors">
                Terms of Service
              </a>
              <a href="/cookies" className="hover:text-white transition-colors">
                Cookie Policy
              </a>
              <a href="/privacy#hak-pengguna" className="hover:text-white transition-colors">
                GDPR
              </a>
            </div>
          </div>
        </motion.div>
      </div>
    </footer>
  );
}
