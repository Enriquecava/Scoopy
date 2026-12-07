class CleanupStaleProductVerificationBatchesJob < ApplicationJob
  queue_as :default

  PROCESSING_STALE_AFTER = 10.minutes
  PENDING_STALE_AFTER = 30.minutes
  IDENTIFICATION_PROCESSING_STALE_AFTER = 1.minute
  IDENTIFICATION_PENDING_STALE_AFTER = 2.minutes

  def perform
    fail_stale_batches("processing", PROCESSING_STALE_AFTER)
    fail_stale_batches("pending", PENDING_STALE_AFTER)
    fail_stale_identifications
  end

  private

  def fail_stale_identifications
    {
      "processing" => IDENTIFICATION_PROCESSING_STALE_AFTER,
      "pending" => IDENTIFICATION_PENDING_STALE_AFTER
    }.each do |status, age|
      ProductIdentification.where(status: status).where("updated_at < ?", age.ago).find_each do |identification|
        identification.with_lock do
          next unless identification.public_send("#{status}?")

          identification.update!(
            status: :failed,
            identification_error: "identification_timeout",
            url: nil,
            finished_at: Time.current
          )
        end
      end
    end
  end

  def fail_stale_batches(status, age)
    ProductVerificationBatch.where(status: status).where("updated_at < ?", age.ago).find_each do |batch|
      batch.with_lock do
        next unless batch.public_send("#{status}?")

        now = Time.current
        batch.items.where(status: %w[pending processing]).update_all(
          status: "failed",
          verification_error: "verification_timeout",
          finished_at: now,
          updated_at: now
        )

        items = batch.items.reload
        success_count = items.count(&:completed?)
        batch.update!(
          status: :failed,
          total: items.size,
          success_count: success_count,
          failed_count: items.size - success_count,
          error: "Verification timed out",
          finished_at: now
        )
      end
    end
  end
end
