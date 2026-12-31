class ProductsController < ApplicationController
  VERIFICATION_REQUESTS_PER_MINUTE = 5

  class ProductCreationError < StandardError
    attr_reader :status, :payload

    def initialize(status:, payload:)
      @status = status
      @payload = payload
      super()
    end
  end

  before_action :authenticate_user!
  before_action :require_admin!, only: %i[ update destroy ]
  before_action :set_product, only: %i[ show update destroy price_history incidents ]

  # GET /products
  def index
    allowed_params = %w[filter category_id brand_id category_ids brand_ids page per_page sort]
    unsupported_params = request.query_parameters.keys - allowed_params
    if unsupported_params.any?
      render json: { error: "unsupported parameter" }, status: :bad_request
      return
    end

    page = Integer(params[:page] || 1)
    per_page = Integer(params[:per_page] || 10)
    category_ids = parse_catalog_ids(params[:category_ids])
    brand_ids = parse_catalog_ids(params[:brand_ids])
    category_ids << Integer(params[:category_id]) if params[:category_id].present?
    brand_ids << Integer(params[:brand_id]) if params[:brand_id].present?
    category_ids.uniq!
    brand_ids.uniq!
    sort = params[:sort].presence || "relevance"

    if page < 1 || per_page < 1 || per_page > 100 ||
        category_ids.any? { |id| id < 1 } || brand_ids.any? { |id| id < 1 } ||
        !%w[relevance name_asc].include?(sort)
      render json: { error: "invalid pagination or filter parameters" }, status: :bad_request
      return
    end

    products = Product.all
    products = products.where(category_id: category_ids) if category_ids.any?
    products = products.where(brand_id: brand_ids) if brand_ids.any?

    filter = params[:filter].to_s.strip
    if filter.present?
      escaped_filter = ActiveRecord::Base.sanitize_sql_like(filter)
      search_pattern = "%#{escaped_filter}%"
      products = products.where(
        "products.name ILIKE :filter OR products.id::text ILIKE :filter OR EXISTS (" \
        "SELECT 1 FROM providers_products " \
        "WHERE providers_products.product_id = products.id AND providers_products.ssn ILIKE :filter)",
        filter: search_pattern
      )
    end

    total_count = products.count
    total_pages = (total_count + per_page - 1) / per_page
    ordering = "LOWER(products.name) ASC, products.id ASC"
    if sort == "relevance" && filter.present?
      quoted_exact = ActiveRecord::Base.connection.quote(filter.downcase)
      quoted_prefix = ActiveRecord::Base.connection.quote("#{ActiveRecord::Base.sanitize_sql_like(filter.downcase)}%")
      ordering = "CASE WHEN LOWER(products.name) = #{quoted_exact} THEN 0 " \
        "WHEN LOWER(products.name) LIKE #{quoted_prefix} THEN 1 ELSE 2 END ASC, #{ordering}"
    end

    products = products
      .includes(:brand, :category)
      .order(Arel.sql(ordering))
      .offset((page - 1) * per_page)
      .limit(per_page)
      .to_a

    latest_prices = if products.any?
      PriceHistory.where(product_id: products.map(&:id))
        .select("DISTINCT ON (price_histories.product_id) price_histories.*")
        .order(Arel.sql("price_histories.product_id ASC, price_histories.created_at DESC, price_histories.id DESC"))
        .includes(:provider, :providers_product)
        .index_by(&:product_id)
    else
      {}
    end

    render json: {
      products: products.map { |product| ProductPayload.list(product, latest_offer: latest_prices[product.id]) },
      pagination: {
        page: page,
        per_page: per_page,
        total_count: total_count,
        total_pages: total_pages
      }
    }
  rescue ArgumentError, TypeError
    render json: { error: "invalid pagination or filter parameters" }, status: :bad_request
  end

  # GET /products/1
  def show
    render json: ProductPayload.detail(@product)
  end

  # POST /products
  def create
    name = params.require(:name)
    provider_products = params.require(:provider_products)

    unless name.is_a?(String)
      render json: { error: "name must be a string" }, status: :bad_request
      return
    end

    name = name.strip

    if name.blank?
      render json: { error: "name cannot be blank" }, status: :bad_request
      return
    end

    if name.length < 2
      render json: { error: "name must be at least 2 characters" }, status: :bad_request
      return
    end

    if name.length > 255
      render json: { error: "name must not exceed 255 characters" }, status: :bad_request
      return
    end

    unless provider_products.is_a?(Array)
      render json: { error: "provider_products must be an array" }, status: :bad_request
      return
    end

    if provider_products.empty?
      render json: { error: "provider_products cannot be empty" }, status: :bad_request
      return
    end
    normalized_provider_products = provider_products.each_with_index.map do |pp_data, index|
      unless pp_data.is_a?(ActionController::Parameters) || pp_data.is_a?(Hash)
        render json: { error: "provider_product must be an object", invalid_index: index }, status: :bad_request
        return
      end

      provider_id_value = pp_data[:provider_id] || pp_data["provider_id"]
      ssn = pp_data[:ssn] || pp_data["ssn"]

      unless provider_id_value && ssn
        render json: {
          error: "provider_id and ssn are required for each provider_product",
          invalid_index: index
        }, status: :bad_request
        return
      end

      unless ssn.is_a?(String)
        render json: {
          error: "ssn must be a string",
          invalid_index: index
        }, status: :bad_request
        return
      end

      begin
        provider_id = Integer(provider_id_value)
      rescue ArgumentError, TypeError
        render json: { error: "provider_id must be an integer", invalid_index: index }, status: :bad_request
        return
      end

      unless provider_id.positive? && Provider.exists?(provider_id)
        render json: { error: "provider_id is invalid", invalid_index: index }, status: :bad_request
        return
      end

      if ssn.strip.blank?
        render json: {
          error: "ssn cannot be blank",
          invalid_index: index
        }, status: :bad_request
        return
      end

      { provider_id: provider_id, ssn: ssn.strip }
    end

    if normalized_provider_products.map { |item| [ item[:provider_id], item[:ssn] ] }.uniq.length != normalized_provider_products.length
      render json: { error: "duplicate provider_id and ssn pairs are not allowed" }, status: :bad_request
      return
    end

    if normalized_provider_products.length > ProductVerificationService::MAX_BATCH_SIZE
      render json: { error: "provider_products cannot exceed #{ProductVerificationService::MAX_BATCH_SIZE} items" }, status: :bad_request
      return
    end

    requested_brand_id = params[:brand_id]
    requested_brand_name = params[:brand_name].to_s.strip.presence

    begin
      @product = ActiveRecord::Base.transaction do
        brand = if requested_brand_id.present?
          Brand.find(requested_brand_id)
        elsif requested_brand_name.present?
          normalized_name = normalize_brand_name(requested_brand_name)
          Brand.all.detect { |candidate| normalize_brand_name(candidate.name) == normalized_name } || Brand.create!(name: requested_brand_name)
        end
        product = Product.create!(name: name, brand: brand)

        normalized_provider_products.each do |provider_product_data|
          provider_id = provider_product_data[:provider_id]
          ssn = provider_product_data[:ssn]
          existing = ProvidersProduct.includes(:product).find_by(provider_id: provider_id, ssn: ssn)

          if existing.present?
            raise ProductCreationError.new(
              status: :bad_request,
              payload: {
                errors: [ {
                  error: "duplicate_ssn",
                  provider_id: provider_id,
                  ssn: ssn,
                  existing_product_id: existing.product_id,
                  product_name: existing.product.name
                } ]
              }
            )
          end

          product.providers_products.create!(
            provider_id: provider_id,
            ssn: ssn
          )
        end

        product
      end
    rescue ProductCreationError => e
      render json: e.payload, status: e.status
      return
    rescue ActiveRecord::RecordNotUnique
      conflict = nil
      normalized_provider_products.each do |provider_product_data|
        conflict = duplicate_provider_product(provider_product_data[:provider_id], provider_product_data[:ssn])
        break if conflict
      end

      render_duplicate_provider_product(conflict)
      return
    rescue ActiveRecord::RecordInvalid => e
      render json: { errors: [ { error: "validation_failed", details: e.record.errors.full_messages } ] }, status: :unprocessable_content
      return
    end

    render json: ProductPayload.detail(@product), status: :created, location: @product
  end

  # PATCH/PUT /products/1
  def update
    product_params = update_product_params
    providers_products_attributes = product_params.delete(:providers_products_attributes)
    candidate_pairs = []

    Product.transaction do
      @product.update!(product_params)
      Array(providers_products_attributes).each do |attributes|
        provider_id = attributes[:provider_id]
        raise ActiveRecord::RecordNotFound if provider_id.blank?

        providers_product = if attributes[:id].present?
          @product.providers_products.find(attributes[:id])
        else
          matches = @product.providers_products.where(provider_id: provider_id).limit(2).to_a
          raise ProductCreationError.new(status: :conflict, payload: { error: "listing_id_required" }) if matches.size > 1
          matches.first || raise(ActiveRecord::RecordNotFound)
        end
        if providers_product.provider_id.to_s != provider_id.to_s
          raise ProductCreationError.new(status: :bad_request, payload: { error: "provider mismatch" })
        end

        if ActiveModel::Type::Boolean.new.cast(attributes[:_destroy])
          providers_product.destroy!
        elsif attributes.key?(:ssn)
          normalized_ssn = attributes[:ssn].to_s.strip
          raise ProductCreationError.new(
            status: :bad_request,
            payload: { error: "ssn cannot be blank" }
          ) if normalized_ssn.blank?

          candidate_pairs << [ provider_id, normalized_ssn ]
          existing = duplicate_provider_product(provider_id, normalized_ssn, excluding_id: providers_product.id)
          raise_duplicate_provider_product(existing) if existing

          providers_product.update!(ssn: normalized_ssn)
        end
      end
    end

    render json: ProductPayload.detail(@product.reload)
  rescue ActiveRecord::RecordNotFound
    render json: { error: "provider product not found" }, status: :not_found
  rescue ProductCreationError => e
    render json: e.payload, status: e.status
  rescue ActiveRecord::RecordNotUnique
    conflict = nil
    candidate_pairs.each do |provider_id, ssn|
      conflict = duplicate_provider_product(provider_id, ssn)
      break if conflict
    end

    render_duplicate_provider_product(conflict)
  rescue ActiveRecord::RecordInvalid => e
    render json: { errors: [ { error: "validation_failed", details: e.record.errors.full_messages } ] }, status: :unprocessable_content
  rescue ActiveRecord::RecordNotDestroyed
    render json: { error: "in_use" }, status: :conflict
  end

  # DELETE /products/1
  def destroy
    @product.destroy!
  end

  # GET /products/1/price_history
  def price_history
    period = params[:period].presence || "15_days"
    period_start = case period
    when "15_days" then 15.days.ago
    when "1_month" then 1.month.ago
    when "3_months" then 3.months.ago
    when "1_year" then 1.year.ago
    when "all" then nil
    else
      render json: { error: "invalid period" }, status: :bad_request
      return
    end

    history_scope = @product.price_histories
    history_scope = history_scope.where(created_at: period_start..) if period_start
    history_fields = {
      only: [ :id, :price, :currency, :created_at, :provider_id, :providers_product_id, :product_presentation_id ],
      methods: [ :provider_name ]
    }
    histories = history_scope.includes(:provider).order(created_at: :desc).as_json(**history_fields)
    latest_prices = @product.price_histories
      .where.not(providers_product_id: nil)
      .select("DISTINCT ON (providers_product_id, product_presentation_id) price_histories.*")
      .order(:providers_product_id, :product_presentation_id, created_at: :desc)
      .includes(:provider)
      .as_json(**history_fields)

    render json: {
      id: @product.id,
      name: @product.name,
      price_history: histories,
      latest_prices: latest_prices
    }
  end

  # GET /products/1/incidents
  def incidents
    scope = @product.scraper_incidents.includes(:provider)
    scope = scope.where(status: :open) unless current_user.admin? && params[:include_resolved] == "true"
    incidents = scope
      .order(created_at: :desc)
      .map do |incident|
        incident.as_json(
          only: %i[id product_id provider_id providers_product_id product_presentation_id status created_at],
          methods: [ :provider_name ]
        )
      end

    render json: incidents
  end

  def screenshot
    filename = params[:filename].to_s
    return head :not_found if filename.blank? || !filename.match?(/\A[a-f0-9-]{36}\.png\z/)

    screenshot_dir = TemporaryScreenshotService::DIRECTORY.expand_path
    file_path = screenshot_dir.join(filename)
    return head :not_found unless file_path.file?

    file_realpath = file_path.realpath
    screenshot_root = screenshot_dir.realpath
    return head :not_found unless file_realpath.to_s == file_path.to_s || file_realpath.to_s.start_with?("#{screenshot_root}/")

    send_file file_realpath, type: "image/png", disposition: "inline"
  rescue Errno::ENOENT
    head :not_found
  end

  def verify
    payload = request.body.read
    items = payload.present? ? JSON.parse(payload) : []

    ProductVerificationService.validate_items!(items)

    batch = nil
    rate_limited = false

    User.transaction do
      user = User.lock.find(current_user.id)
      recent_requests = user.product_verification_batches.where("created_at >= ?", 1.minute.ago).count
      active_batch = user.product_verification_batches.where(status: %w[pending processing]).exists?

      if recent_requests >= VERIFICATION_REQUESTS_PER_MINUTE || active_batch
        rate_limited = true
        next
      end

      batch = user.product_verification_batches.create!(total: items.size)
      items.each_with_index do |item, index|
        item = {} unless item.is_a?(Hash)
        batch.items.create!(
          position: index,
          provider_id: item["provider_id"] || item[:provider_id],
          ssn: item["ssn"] || item[:ssn]
        )
      end
    end

    if rate_limited
      response.set_header("Retry-After", "60")
      render json: { error: "rate_limited" }, status: :too_many_requests
      return
    end

    render json: { id: batch.id, status: batch.status }, status: :accepted
  rescue JSON::ParserError
    render json: { error: "Invalid JSON payload" }, status: :bad_request
  rescue ArgumentError => e
    render json: { error: e.message }, status: :bad_request
  rescue ActiveRecord::RecordNotUnique
    response.set_header("Retry-After", "60")
    render json: { error: "rate_limited" }, status: :too_many_requests
  rescue ProductVerificationBatch::QueueingError
    render json: { error: "verification_unavailable" }, status: :service_unavailable
  end

  def verification_batch
    batch = current_user.product_verification_batches.find(params[:id])
    render json: batch.response_payload, status: :ok
  rescue ActiveRecord::RecordNotFound
    render json: { error: "Verification batch not found" }, status: :not_found
  end

  private

  def parse_catalog_ids(value)
    Array(value).flat_map { |item| item.to_s.split(",") }.reject(&:blank?).map { |id| Integer(id) }.uniq
  end
    def normalize_brand_name(value)
      I18n.transliterate(value.to_s).strip.downcase.gsub(/\s+/, " ")
    end

    def duplicate_provider_product(provider_id, ssn, excluding_id: nil)
      return if provider_id.blank? || ssn.blank?

      ProvidersProduct.includes(:product).where(provider_id: provider_id, ssn: ssn)
        .where.not(id: excluding_id).first
    end

    def raise_duplicate_provider_product(existing)
      raise ProductCreationError.new(
        status: :bad_request,
        payload: {
          errors: [ {
            error: "duplicate_ssn",
            provider_id: existing.provider_id,
            ssn: existing.ssn,
            existing_product_id: existing.product_id,
            product_name: existing.product.name
          } ]
        }
      )
    end

    def render_duplicate_provider_product(conflict)
      if conflict
        raise_duplicate_provider_product(conflict)
      else
        render json: { errors: [ { error: "provider_product_conflict" } ] }, status: :unprocessable_content
      end
    rescue ProductCreationError => e
      render json: e.payload, status: e.status
    end

    # Use callbacks to share common setup or constraints between actions.
    def set_product
      @product = Product.find(params.expect(:id))
    end

    def post_product_params
      params.require(:product).permit(
        :name,
        providers_products_attributes: [ :ssn, :provider_id ]
      )
    end

    def update_product_params
      params.require(:product).permit(
        :name, :brand_id, :category_id,
        providers_products_attributes: [ :id, :ssn, :provider_id, :_destroy ]
      )
    end
end
