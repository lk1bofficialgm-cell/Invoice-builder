export default function ShareNotFound() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
      <div className="card max-w-sm p-8 text-center">
        <p className="text-4xl">📄</p>
        <h1 className="mt-3 text-lg font-bold">
          Invoice not found · Fatura não encontrada
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          This invoice link is invalid or has been removed. · Este link de
          fatura é inválido ou foi removido.
        </p>
      </div>
    </div>
  );
}
