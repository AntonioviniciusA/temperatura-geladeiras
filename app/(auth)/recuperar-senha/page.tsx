import Link from "next/link";
export default function RecuperarSenhaPage() {
  return <main className="min-h-screen bg-background flex items-center justify-center p-4">
    <section className="max-w-md space-y-4 rounded-xl border bg-card p-6">
      <h1 className="text-xl font-semibold">Recuperação de senha</h1>
      <p className="text-sm text-muted-foreground">A recuperação por e-mail não está configurada. Para mudar sua senha, entre no sistema e abra Configurações, informando a senha atual.</p>
      <Link href="/login" className="text-primary underline">Voltar para o acesso</Link>
    </section>
  </main>;
}
