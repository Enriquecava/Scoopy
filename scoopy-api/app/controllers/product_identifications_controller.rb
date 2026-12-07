class ProductIdentificationsController < ApplicationController
  IDENTIFICATIONS_PER_MINUTE = 5
  MAX_BATCH_ITEMS = 7
  MAX_URL_LENGTH = 2_048

  before_action :authenticate_user!

  def create
    batch_mode = params.key?(:items)
    request_items = batch_mode ? params[:items] : [ { provider_id: params[:provider_id], url: params[:url] } ]
    return render_invalid_batch unless request_items.is_a?(Array) && request_items.any?
    return render_batch_limit_exceeded if request_items.length > MAX_BATCH_ITEMS

    entries = request_items.each_with_index.map { |item, index| prepare_item(item, index) }
    if !batch_mode && entries.first[:error]
      render_item_validation_error(entries.first)
      return
    end

    batch_id = SecureRandom.uuid
    valid_entries = entries.select { |entry| entry[:provider] }
    rate_limited = false

    if valid_entries.any?
      User.transaction do
        user = User.lock.find(current_user.id)
        recent_batches = user.product_identifications
          .where("created_at >= ?", 1.minute.ago)
          .distinct
          .count(:batch_id)
        active_request = user.product_identifications.where(status: %w[pending processing]).exists?

        if recent_batches >= IDENTIFICATIONS_PER_MINUTE || active_request
          rate_limited = true
          next
        end

        valid_entries.each do |entry|
          entry[:record] = user.product_identifications.create!(
            provider: entry[:provider],
            url: entry[:url],
            batch_id: batch_id
          )
        end
      end
    end

    if rate_limited
      response.set_header("Retry-After", "60")
      render json: { error: "rate_limited" }, status: :too_many_requests
      return
    end

    queue_failures = 0
    valid_entries.each do |entry|
      begin
        ProductIdentificationJob.perform_later(entry[:record].id)
      rescue ActiveJob::EnqueueError => e
        entry[:record].update!(
          status: :failed,
          identification_error: "identification_unavailable",
          url: nil,
          finished_at: Time.current
        )
        entry[:enqueue_error] = true
        queue_failures += 1
        Rails.logger.error("Product identification could not be queued: #{e.class}: #{e.message}")
      end
    end

    if batch_mode
      render json: {
        batch_id: batch_id,
        items: entries.map { |entry| batch_item_payload(entry) }
      }, status: :accepted
      return
    end

    if queue_failures.positive?
      render json: { error: "identification_unavailable" }, status: :service_unavailable
      return
    end

    identification = valid_entries.first[:record]
    render json: { id: identification.id, status: identification.status }, status: :accepted
  rescue ActiveRecord::RecordNotUnique
    response.set_header("Retry-After", "60")
    render json: { error: "rate_limited" }, status: :too_many_requests
  rescue ActiveRecord::RecordInvalid => e
    Rails.logger.error("Product identification request was invalid: #{e.class}: #{e.message}")
    render json: { error: "identification_unavailable" }, status: :service_unavailable
  end

  def show
    identification = current_user.product_identifications.find(params[:id])
    render json: identification.response_payload
  rescue ActiveRecord::RecordNotFound
    render json: { error: "identification_not_found" }, status: :not_found
  end

  private

  def prepare_item(item, index)
    unless item.is_a?(ActionController::Parameters) || item.is_a?(Hash)
      return { index: index, error: "invalid_provider" }
    end

    provider_id = Integer(item[:provider_id])
    unless ProductIdentificationService::SUPPORTED_PROVIDER_IDS.include?(provider_id)
      return { index: index, provider_id: provider_id, error: "invalid_provider" }
    end

    provider = Provider.find_by(id: provider_id)
    return { index: index, provider_id: provider_id, error: "invalid_provider" } unless provider

    product_url, url_error = validate_product_url(item[:url], provider)
    return { index: index, provider_id: provider_id, error: url_error, provider_url: provider.url } if url_error == "provider_url_mismatch"
    return { index: index, provider_id: provider_id, error: url_error } if url_error

    { index: index, provider_id: provider_id, provider: provider, url: product_url }
  rescue ArgumentError, TypeError
    { index: index, error: "invalid_provider" }
  end

  def batch_item_payload(entry)
    record = entry[:record]
    payload = {
      index: entry[:index],
      provider_id: entry[:provider_id],
      id: record&.id,
      status: record&.status || "failed"
    }
    payload[:error] = entry[:error] if entry[:error]
    payload[:provider_url] = entry[:provider_url] if entry[:provider_url]
    payload[:error] = "identification_unavailable" if entry[:enqueue_error]
    payload
  end

  def render_item_validation_error(entry)
    payload = { error: entry[:error] }
    payload[:provider_url] = entry[:provider_url] if entry[:provider_url]
    render json: payload, status: :bad_request
  end

  def render_invalid_batch
    render json: { error: "invalid_batch" }, status: :bad_request
  end

  def render_batch_limit_exceeded
    render json: { error: "batch_limit_exceeded" }, status: :unprocessable_entity
  end

  def validate_product_url(value, provider)
    return [ nil, "invalid_url" ] unless value.is_a?(String) && value.length.between?(1, MAX_URL_LENGTH)

    uri = URI.parse(value)
    provider_uri = URI.parse(provider.url)
    return [ nil, "invalid_url" ] unless uri.is_a?(URI::HTTPS) && uri.host.present? && uri.userinfo.nil? && uri.port == 443
    return [ nil, "provider_url_mismatch" ] unless provider_uri.host.present?

    provider_host = normalize_provider_host(provider_uri.host)
    requested_host = normalize_provider_host(uri.host)
    unless requested_host == provider_host || requested_host.end_with?(".#{provider_host}")
      return [ nil, "provider_url_mismatch" ]
    end

    [ uri.to_s, nil ]
  rescue URI::InvalidURIError
    [ nil, "invalid_url" ]
  end

  def normalize_provider_host(host)
    host.downcase.delete_suffix(".").sub(/\Awww\./, "")
  end
end
