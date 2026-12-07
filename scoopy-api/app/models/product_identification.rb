class ProductIdentification < ApplicationRecord
  belongs_to :user
  belongs_to :provider

  enum :status, {
    pending: "pending",
    processing: "processing",
    completed: "completed",
    failed: "failed"
  }

  before_validation :assign_batch_id, on: :create

  validates :batch_id, presence: true
  validates :status, inclusion: { in: statuses.keys }

  def response_payload
    {
      id: id,
      status: status,
      identifiers: completed? ? identifiers : nil,
      error: failed? ? identification_error : nil
    }
  end

  private

  def assign_batch_id
    self.batch_id ||= SecureRandom.uuid
  end
end
