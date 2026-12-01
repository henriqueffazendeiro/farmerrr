import { NextResponse, type NextRequest } from 'next/server'
import { INVITE_CODE, INVITE_COOKIE } from '@/lib/billing/invites'

/** Link de convite (acesso gratuito): guarda o código neste browser e segue para o registo normal. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.trim().toUpperCase()
  const response = NextResponse.redirect(new URL('/registar', request.url))
  if (INVITE_CODE.test(code)) {
    response.cookies.set(INVITE_COOKIE, code, { httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 30 * 86400 })
  }
  return response
}
