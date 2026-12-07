class ProductIdentificationJob < ApplicationJob
  queue_as :verification
  limits_concurrency to: 3, key: ->(_identification_id) { "product_verification" }, duration: 5.minutes

  def perform(identification_id)
    identification = ProductIdentification.find_by(id: identification_id)
    return unless identification

    claimed = identification.with_lock do
      next false unless identification.pending?

      identification.update!(status: :processing, started_at: Time.current)
      true
    end
    return unless claimed

    identifiers = ProductIdentificationService.identify(
      provider_id: identification.provider_id,
      product_url: identification.url
    )
    finish_identification(identification, status: :completed, identifiers: identifiers)
  rescue ProductIdentificationService::IdentificationError => e
    finish_identification(identification, status: :failed, error: e.code)
  rescue StandardError => e
    Rails.logger.error("Product identification failed for request=#{identification_id}: #{e.class}: #{e.message}")
    finish_identification(identification, status: :failed, error: "identification_failed")
  end

  private

  def finish_identification(identification, status:, identifiers: nil, error: nil)
    return unless identification

    identification.reload.with_lock do
      return unless identification.processing?

      identification.update!(
        status: status,
        identifiers: identifiers,
        identification_error: error,
        url: nil,
        finished_at: Time.current
      )
    end
  end
end
