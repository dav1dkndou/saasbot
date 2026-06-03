import { logger } from '@/lib/logger';
import { NextRequest, NextResponse } from 'next/server';
import { createRouteHandlerClient } from '@supabase/auth-helpers-nextjs';
import { cookies } from 'next/headers';
import type { Database } from '@/lib/supabase';

type UpdateNameBody = {
  newFullName?: unknown;
};

const NAME_REGEX = /^[a-zA-Z\s\.\-']+$/;

const parseAndValidateName = (body: UpdateNameBody): { ok: true; value: string } | { ok: false; error: string } => {
  if (typeof body.newFullName !== 'string') {
    return { ok: false, error: 'Nama lengkap wajib diisi' };
  }

  const trimmedName = body.newFullName.trim();

  if (trimmedName.length < 3) {
    return { ok: false, error: 'Nama lengkap minimal 3 karakter' };
  }

  if (trimmedName.length > 100) {
    return { ok: false, error: 'Nama lengkap maksimal 100 karakter' };
  }

  if (!NAME_REGEX.test(trimmedName)) {
    return { ok: false, error: 'Nama hanya boleh berisi huruf, spasi, titik, tanda hubung, dan apostrof' };
  }

  return { ok: true, value: trimmedName };
};

export async function POST(request: NextRequest) {
  try {
    const cookieStore = cookies();
    const supabase = createRouteHandlerClient<Database>({ cookies: () => cookieStore });

    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError || !session) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 });
    }

    const body = (await request.json()) as UpdateNameBody;
    const parsedName = parseAndValidateName(body);

    if (!parsedName.ok) {
      return NextResponse.json({ success: false, error: parsedName.error }, { status: 400 });
    }

    const { data: updatedProfile, error: updateError } = await supabase
      .from('profiles')
      .update({ full_name: parsedName.value })
      .eq('user_id', session.user.id)
      .select('id, full_name')
      .single();

    if (updateError) {
      logger.error('[ProfileUpdate] Error updating profile:', updateError);
      return NextResponse.json({ success: false, error: 'Gagal memperbarui nama profil' }, { status: 500 });
    }

    if (!updatedProfile) {
      logger.error('[ProfileUpdate] Profile not found for user:', session.user.id);
      return NextResponse.json({ success: false, error: 'Profil tidak ditemukan' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: {
        full_name: updatedProfile.full_name,
      },
    });
  } catch (error) {
    logger.error('[ProfileUpdate] Unexpected error:', error);
    return NextResponse.json({ success: false, error: 'Terjadi kesalahan server' }, { status: 500 });
  }
}
