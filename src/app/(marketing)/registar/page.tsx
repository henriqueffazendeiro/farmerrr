import type { Metadata } from 'next'
import { AuthLanding } from '@/components/auth/auth-landing'

export const metadata: Metadata = { title: 'Criar conta', robots: { index: false, follow: true } }

// Por trás do pop-up está a página inicial, com as competições a decorrer.
export const revalidate = 300

export default function SignUpPage() { return <AuthLanding /> }
