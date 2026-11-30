import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ApiError } from '../../api/errors'
import { createSale } from '../../api/salesApi'
import { getVehicle } from '../../api/vehiclesApi'
import { useAuth } from '../../auth/AuthContext'
import {
  ErrorMessage,
  LoadingMessage,
} from '../../components/feedback/AsyncFeedback'
import { VehicleStatusBadge } from '../../components/vehicles/VehicleStatusBadge'
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from '../../types/sale'
import type { Vehicle } from '../../types/vehicle'
import { formatCurrency, formatMileage } from '../../utils/format'

function getPurchaseErrorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) {
    return 'Não foi possível registrar a compra.'
  }
  if (err.status === 409) {
    return 'Este veículo não está mais disponível para compra.'
  }
  if (err.status === 422) {
    return 'Revise os dados da compra e tente novamente.'
  }
  return err.detail
}

export function VehicleDetailsPage() {
  const { vehicleId } = useParams<{ vehicleId: string }>()
  const navigate = useNavigate()
  const { user, clienteId, getAccessToken } = useAuth()

  const [vehicle, setVehicle] = useState<Vehicle | null>(null)
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('PIX')
  const [purchaseError, setPurchaseError] = useState<string | null>(null)
  const [submittingPurchase, setSubmittingPurchase] = useState(false)

  const loadVehicle = useCallback(async () => {
    if (!vehicleId) {
      setNotFound(true)
      setLoading(false)
      return
    }

    setLoading(true)
    setError(null)
    setNotFound(false)

    try {
      const data = await getVehicle(vehicleId)
      setVehicle(data)
    } catch (err) {
      setVehicle(null)
      if (err instanceof ApiError && err.status === 404) {
        setNotFound(true)
      } else {
        const message =
          err instanceof ApiError
            ? err.detail
            : 'Não foi possível carregar este veículo.'
        setError(message)
      }
    } finally {
      setLoading(false)
    }
  }, [vehicleId])

  useEffect(() => {
    void loadVehicle()
  }, [loadVehicle])

  async function handlePurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!vehicle || vehicle.status !== 'DISPONIVEL') {
      setPurchaseError('Este veículo não está mais disponível para compra.')
      return
    }

    if (!clienteId) {
      setPurchaseError(
        'Sua conta não está vinculada a um cadastro de cliente. Contate a concessionária.',
      )
      return
    }

    const token = getAccessToken()
    if (!token) {
      setPurchaseError('Sua sessão expirou. Entre novamente para continuar.')
      return
    }

    setSubmittingPurchase(true)
    setPurchaseError(null)
    try {
      const sale = await createSale(
        { veiculo_id: vehicle.id, forma_pagamento: paymentMethod },
        token,
      )
      navigate(`/account/purchases/${sale.id}`)
    } catch (err) {
      setPurchaseError(getPurchaseErrorMessage(err))
    } finally {
      setSubmittingPurchase(false)
    }
  }

  if (loading) {
    return <LoadingMessage label="Carregando veículo…" />
  }

  if (notFound) {
    return (
      <article className="page-content">
        <h1>Veículo não encontrado</h1>
        <p className="text-muted">O veículo solicitado não existe ou foi removido.</p>
        <Link to="/vehicles">Voltar ao catálogo</Link>
      </article>
    )
  }

  if (error || !vehicle) {
    return (
      <ErrorMessage
        title="Erro ao carregar veículo"
        message={error ?? 'Ocorreu um erro inesperado.'}
        onRetry={() => void loadVehicle()}
      />
    )
  }

  const title = `${vehicle.marca} ${vehicle.modelo}`
  const isAvailable = vehicle.status === 'DISPONIVEL'
  const isClient = user?.role === 'CLIENT'

  return (
    <article className="vehicle-detail page-content">
      <p className="vehicle-detail__back">
        <Link to="/vehicles">Voltar ao catálogo</Link>
      </p>

      <header className="vehicle-detail__header">
        <div>
          <h1>{title}</h1>
          <p className="vehicle-detail__subtitle text-muted">
            {vehicle.ano} · {vehicle.cor}
          </p>
        </div>
        <VehicleStatusBadge status={vehicle.status} />
      </header>

      <div className="vehicle-detail__layout">
        <div className="vehicle-detail__visual" aria-hidden="true">
          <span>{vehicle.marca.charAt(0)}</span>
        </div>

        <div className="vehicle-detail__info">
          <dl className="detail-list">
            <dt>Preço</dt>
            <dd className="vehicle-detail__price">{formatCurrency(vehicle.preco)}</dd>
            <dt>Quilometragem</dt>
            <dd>{formatMileage(vehicle.quilometragem)}</dd>
            <dt>Ano</dt>
            <dd>{vehicle.ano}</dd>
            <dt>Cor</dt>
            <dd>{vehicle.cor}</dd>
            <dt>Status</dt>
            <dd>
              <VehicleStatusBadge status={vehicle.status} />
            </dd>
          </dl>

          <section className="vehicle-detail__description">
            <h2>Descrição</h2>
            {vehicle.descricao.trim() ? (
              <p>{vehicle.descricao}</p>
            ) : (
              <p className="text-muted">Sem descrição adicional informada.</p>
            )}
          </section>

          <section className="vehicle-detail__actions" aria-label="Próximos passos">
            {isAvailable ? (
              <p>
                {isClient
                  ? 'Este veículo está disponível. Selecione a forma de pagamento para registrar sua compra.'
                  : 'Este veículo está disponível no estoque. Compra, test drive e simulação de financiamento exigem conta de cliente.'}
              </p>
            ) : (
              <p className="text-muted">
                Este veículo não está disponível para nova compra. O status exibido é o
                retornado pela API.
              </p>
            )}

            {!user ? (
              <Link
                to="/login"
                state={{ from: `/vehicles/${vehicle.id}` }}
                className="btn-primary btn-primary--inline"
              >
                Entrar para continuar
              </Link>
            ) : null}

            {user && isClient && isAvailable && clienteId ? (
              <form className="test-drive-form" onSubmit={handlePurchase}>
                <div className="form-field">
                  <label htmlFor="purchase-payment-method">Forma de pagamento</label>
                  <select
                    id="purchase-payment-method"
                    value={paymentMethod}
                    onChange={(event) =>
                      setPaymentMethod(event.target.value as PaymentMethod)
                    }
                    disabled={submittingPurchase}
                    required
                  >
                    {PAYMENT_METHODS.map((method) => (
                      <option key={method} value={method}>
                        {PAYMENT_METHOD_LABELS[method]}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-muted">
                  A solicitação será registrada como pendente. Nenhuma cobrança será
                  processada nesta etapa.
                </p>
                {purchaseError ? (
                  <p className="form-error" role="alert">
                    {purchaseError}
                  </p>
                ) : null}
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={submittingPurchase}
                >
                  {submittingPurchase ? 'Registrando compra…' : 'Comprar veículo'}
                </button>
              </form>
            ) : null}

            {user && isClient && isAvailable && !clienteId ? (
              <p className="form-error" role="alert">
                Sua conta não está vinculada a um cadastro de cliente. Contate a
                concessionária para realizar a compra.
              </p>
            ) : null}

            {user && !isClient ? (
              <p className="text-muted">
                Contas de colaborador utilizam o painel administrativo para operações de
                venda.
              </p>
            ) : null}
          </section>
        </div>
      </div>
    </article>
  )
}
