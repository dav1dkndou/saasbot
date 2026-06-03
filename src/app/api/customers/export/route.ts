import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabase } from '@/lib/supabase';
import { withErrorHandler, parseBody, validateRequired, AuthenticationError, ValidationError } from '@/features/common';
import ExcelJS from 'exceljs';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

type ExportCustomerRow = Record<string, string | number | null | undefined>;

export const POST = withErrorHandler(async (request: NextRequest) => {
  const supabase = await createServerSupabase();

  const {
    data: { user }
  } = await supabase.auth.getUser();

  if (!user) {
    throw new AuthenticationError('Unauthorized');
  }

  const body = await parseBody<{
    customers: ExportCustomerRow[];
    totalCustomers: number;
    activeCustomers: number;
    vipCustomers: number;
    totalRevenue: number;
    totalBalance: number;
  }>(request);
  validateRequired(body, ['customers']);

  if (!Array.isArray(body.customers)) {
    throw new ValidationError('Invalid customers data');
  }

  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Data Customers');

  worksheet.addRow([]).commit();
  worksheet.addRow(['LAPORAN DATA CUSTOMERS']).commit();
  worksheet.addRow(['Tanggal Export:', new Date().toLocaleDateString('id-ID')]).commit();
  worksheet.addRow(['User ID:', user.id]).commit();
  worksheet.addRow([]).commit();

  worksheet.addRow(['RINGKASAN']).commit();
  worksheet.addRow(['Total Customers:', body.totalCustomers]).commit();
  worksheet.addRow(['Customer Aktif:', body.activeCustomers]).commit();
  worksheet.addRow(['VIP Customers:', body.vipCustomers]).commit();
  worksheet.addRow(['Total Revenue:', `Rp ${body.totalRevenue.toLocaleString('id-ID')}`]).commit();
  worksheet.addRow(['Total Saldo Customer:', `Rp ${body.totalBalance.toLocaleString('id-ID')}`]).commit();
  worksheet.addRow([]).commit();

  const headers = ['No', 'Nama Lengkap', 'Username', 'Telegram ID', 'Phone', 'Email', 'Status', 'Total Order', 'Total Belanja (Rp)', 'Rata-rata Nilai Order (Rp)', 'Saldo (Rp)', 'Produk Favorit', 'Terakhir Berinteraksi', 'Bergabung Sejak', 'Notes'];

  const headerRow = worksheet.addRow(headers);

  headerRow.eachCell(cell => {
    cell.font = { bold: true, color: { argb: 'FFFFFF' } };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: '366092' }
    };
    cell.border = {
      top: { style: 'thin' },
      left: { style: 'thin' },
      bottom: { style: 'thin' },
      right: { style: 'thin' }
    };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  body.customers.forEach((customer, index) => {
    const row = worksheet.addRow([index + 1, customer['Nama Lengkap'] || '-', customer['Username'] || '-', customer['Telegram ID'] || '-', customer['Phone'] || '-', customer['Email'] || '-', customer['Status'] || '-', customer['Total Order'] || 0, customer['Total Belanja'] || 0, customer['Rata-rata Nilai Order'] || 0, customer['Saldo'] || 0, customer['Produk Favorit'] || '-', customer['Terakhir Berinteraksi'] || '-', customer['Bergabung Sejak'] || '-', customer['Notes'] || '-']);

    row.eachCell((cell, colNumber) => {
      cell.border = {
        top: { style: 'thin' },
        left: { style: 'thin' },
        bottom: { style: 'thin' },
        right: { style: 'thin' }
      };

      if (colNumber === 9 || colNumber === 10 || colNumber === 11) {
        cell.numFmt = '#,##0';
      }

      if (colNumber === 1 || colNumber === 4 || colNumber === 7 || colNumber === 8) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      }
    });
  });

  worksheet.columns.forEach(column => {
    let maxLength = 0;
    if (column.eachCell) {
      column.eachCell({ includeEmpty: false }, cell => {
        const columnLength = cell.value ? cell.value.toString().length : 10;
        if (columnLength > maxLength) {
          maxLength = columnLength;
        }
      });
    }
    column.width = Math.min(maxLength + 2, 50);
  });

  const titleCell = worksheet.getCell('A2');
  titleCell.font = { bold: true, size: 16, color: { argb: '366092' } };
  titleCell.alignment = { horizontal: 'center' };

  worksheet.mergeCells('A2:O2');

  const summaryStartRow = 6;
  for (let i = summaryStartRow; i <= summaryStartRow + 5; i++) {
    const cell = worksheet.getCell(`A${i}`);
    if (cell.value && cell.value.toString().includes(':')) {
      cell.font = { bold: true };
    }
  }

  const buffer = await workbook.xlsx.writeBuffer();

  const response = new NextResponse(buffer);
  response.headers.set('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  response.headers.set('Content-Disposition', 'attachment; filename=customers_export.xlsx');

  return response;
});
