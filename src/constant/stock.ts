import {
  CheckCircle,
  Clock,
  AlertCircle,
  type LucideIcon,
} from 'lucide-react';

type StockStatusConfig = {
  label: string;
  labelId: string;
  color: string;
  bgColor: string;
  icon: LucideIcon;
  description: string;
};

type StockExportActionConfig = {
  label: string;
  description: string;
};

export const STOCK_PAGINATION = {
  DEFAULT_LIMIT: 10,
  DEFAULT_PAGE: 1,
  AVAILABLE_LIMITS: [10, 25, 50, 100],
} as const;

export const STOCK_STATUS = {
  AVAILABLE: 'available',
  USED: 'used',
  RESERVED: 'reserved',
  EXPIRED: 'expired',
} as const;

export type StockStatusType = (typeof STOCK_STATUS)[keyof typeof STOCK_STATUS];

export const STOCK_STATUS_CONFIG: Record<StockStatusType, StockStatusConfig> = {
  [STOCK_STATUS.AVAILABLE]: {
    label: 'Tersedia',
    labelId: 'status.available',
    color: 'text-green-400',
    bgColor: 'bg-green-500/20',
    icon: CheckCircle,
    description: 'Stok tersedia untuk dijual',
  },
  [STOCK_STATUS.USED]: {
    label: 'Terjual',
    labelId: 'status.used',
    color: 'text-red-400',
    bgColor: 'bg-red-500/20',
    icon: CheckCircle,
    description: 'Stok sudah terjual',
  },
  [STOCK_STATUS.RESERVED]: {
    label: 'Reserved',
    labelId: 'status.reserved',
    color: 'text-yellow-400',
    bgColor: 'bg-yellow-500/20',
    icon: Clock,
    description: 'Stok sedang di-hold',
  },
  [STOCK_STATUS.EXPIRED]: {
    label: 'Expired',
    labelId: 'status.expired',
    color: 'text-red-400',
    bgColor: 'bg-red-500/20',
    icon: AlertCircle,
    description: 'Stok sudah expired',
  },
};

export const STOCK_SORT_FIELDS = {
  EMAIL: 'email',
  STATUS: 'status',
  EXPIRED_DATE: 'expired_date',
  CREATED_AT: 'created_at',
  USED_AT: 'used_at',
  PRODUCT: 'product',
  VARIANT: 'variant',
} as const;

export type StockSortField = (typeof STOCK_SORT_FIELDS)[keyof typeof STOCK_SORT_FIELDS];

export const STOCK_IMPORT_FORM = {
  PLACEHOLDER: `email@gmail.com|PASS:password123|PROFILE:John|PIN:1234
kodevoucher12345
email2@gmail.com`,
  DATA_HELP_TEXT: '1 item per baris',
  MIN_ITEMS: 1,
} as const;

export const STOCK_EXPORT_ACTION = {
  NONE: 'none',
  USED: 'used',
  RESERVED: 'reserved',
} as const;

export type StockExportAction = (typeof STOCK_EXPORT_ACTION)[keyof typeof STOCK_EXPORT_ACTION];

export const STOCK_EXPORT_ACTION_CONFIG: Record<StockExportAction, StockExportActionConfig> = {
  [STOCK_EXPORT_ACTION.NONE]: {
    label: 'Export saja',
    description: 'Download file tanpa mengubah status',
  },
  [STOCK_EXPORT_ACTION.USED]: {
    label: 'Tandai terjual',
    description: 'Export dan ubah status menjadi Terjual',
  },
  [STOCK_EXPORT_ACTION.RESERVED]: {
    label: 'Hapus (Reserved)',
    description: 'Export dan tandai akun sebagai Reserved',
  },
};

export const STOCK_TABS = {
  STOCK: 'stock',
  LOGS: 'logs',
} as const;

export type StockTabType = (typeof STOCK_TABS)[keyof typeof STOCK_TABS];

export const STOCK_DATE_FORMAT = {
  DATE_ONLY: {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  } as const,
  DATE_TIME: {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  } as const,
} as const;

export const STOCK_DEBOUNCE = {
  SEARCH: 300,
  FORM_SCROLL: 100,
} as const;

export const STOCK_VALIDATION = {
  MAX_BULK_DELETE: 1000,
  MIN_VARIANT_SELECT: 1,
  MIN_DATA_ROWS: 1,
} as const;

export const STOCK_UI = {
  PAGINATION_DISPLAY_RANGE: 5,
  TABLE_HOVER_EFFECT: 'hover:bg-slate-700/30',
  BUTTON_TRANSITION: 'transition-all',
} as const;

export const STOCK_ERRORS = {
  NO_VARIANT_SELECTED: 'Pilih variant terlebih dahulu',
  NO_DATA_ENTERED: 'Masukkan data stok',
  MINIMAL_ACCOUNTS: 'Masukkan minimal 1 akun',
  NO_SELECTION: 'Pilih akun yang ingin diekspor',
  ALL_SOLD: 'Semua item yang dipilih sudah terjual dan tidak dapat dihapus',
  SOLD_ITEMS_CANNOT_DELETE: 'Tidak dapat menghapus stok yang sudah terjual',
} as const;

export const STOCK_SUCCESS = {
  IMPORT: (count: number) => `${count} akun berhasil diimport!`,
  UPDATE: 'Akun berhasil diupdate',
  DELETE: (count: number) => `${count} akun berhasil dihapus`,
  EXPORT: (count: number) => `Berhasil export ${count} akun`,
  EXPORT_WITH_STATUS: (count: number, action: string) =>
    `${count} akun berhasil di-export dan ${action}`,
} as const;

export const STOCK_FILTER_LABELS = {
  ALL_STORES: 'Semua Store',
  ALL_PRODUCTS: 'Semua Produk',
  ALL_VARIANTS: 'Semua Variant',
  ALL_STATUS: 'Semua Status',
  SEARCH_PLACEHOLDER: 'Cari email atau order ID...',
} as const;

export const STOCK_FORM_LABELS = {
  IMPORT_TITLE: 'Tambahkan Stok Produk',
  IMPORT_SUBTITLE: 'Tambahkan stok produk dengan mudah dan cepat',
  SELECT_VARIANT: 'Pilih salah satu varian produk untuk kita stock',
  SELECT_VARIANT_PLACEHOLDER: '-- Pilih Variant Produk --',
  DATA_STOCK: 'Data Stock',
  EXPIRED_BATCH: 'Expired batch (opsional tapi di isi lebih baik)',
  SAVE_STOCK: 'Simpan Stock',
  EDIT_TITLE: 'Edit Akun',
  EDIT_SUBTITLE: 'Ubah email atau password akun',
  EMAIL_LABEL: 'Email/Kode',
  EMAIL_PLACEHOLDER: 'Email atau kode akun',
  PASSWORD_LABEL: 'Password',
  PASSWORD_PLACEHOLDER: 'Password (kosongkan jika tidak ada)',
  STATUS_LABEL: 'Status',
  EXPIRED_DATE_LABEL: 'Expired Date',
  SAVE_BUTTON: 'Simpan',
  CANCEL_BUTTON: 'Batal',
  DELETE_TITLE: 'Konfirmasi Hapus',
  DELETE_SINGLE: 'Hapus akun ini?',
  DELETE_WARNING: 'Akun yang dihapus tidak dapat dikembalikan. Pastikan Anda sudah yakin sebelum melanjutkan.',
  DELETE_BUTTON: 'Hapus',
  EXPORT_TITLE: 'Export Akun',
  EXPORT_BUTTON: 'Export',
  REFRESH_BUTTON: 'Refresh',
  CLOSE_FORM: 'Tutup Form',
  ADD_STOCK: 'Tambah Stok',
} as const;

export const STOCK_STATS_LABELS = {
  TOTAL: 'Total Akun',
  AVAILABLE: 'Tersedia',
  USED: 'Terjual',
  RESERVED: 'Reserved',
  EXPIRED: 'Expired',
} as const;

export const STOCK_TABLE_LABELS = {
  EMAIL: 'Email/Kode',
  PRODUCT: 'Produk',
  VARIANT: 'Variant',
  STATUS: 'Status',
  EXPIRED: 'Expired',
  ORDER: 'Order',
  CREATED: 'Ditambahkan',
  SOLD: 'Terjual Pada',
  ACTIONS: 'Aksi',
} as const;

export const STOCK_TAB_LABELS = {
  stock: 'Daftar Stok',
  logs: 'Audit Log',
} as const;

export const STOCK_HEADER = {
  TITLE: 'Kelola Stok',
  SUBTITLE: 'Kelola stok akun digital produk Anda',
  EMPTY_STATE_TITLE: 'Tidak ada akun ditemukan',
  EMPTY_STATE_SUBTITLE: 'Pilih produk dan import akun untuk memulai',
  ITEMS_SELECTED: (count: number) => `${count} akun dipilih`,
} as const;

export const STOCK_FIELDS = {
  EMAIL: 'email',
  PASSWORD: 'password',
  STATUS: 'status',
  EXPIRED_DATE: 'expired_date',
  CREATED_AT: 'created_at',
  USED_AT: 'used_at',
  ORDER_ID: 'order_id',
  PRODUCT_ID: 'product_id',
  VARIANT_ID: 'variant_id',
  STORE_ID: 'store_id',
} as const;
