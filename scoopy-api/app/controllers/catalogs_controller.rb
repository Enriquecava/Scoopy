class CatalogsController < ApplicationController
  before_action :authenticate_user!
  before_action :require_admin!, except: :index

  def index
    unsupported_params = request.query_parameters.keys - %w[filter page per_page sort]
    if unsupported_params.any?
      render json: { error: "unsupported parameter" }, status: :bad_request
      return
    end

    records = catalog.all
    filter = params[:filter].to_s.strip
    if filter.present?
      escaped_filter = ActiveRecord::Base.sanitize_sql_like(filter)
      records = records.where("#{catalog.table_name}.name ILIKE ?", "%#{escaped_filter}%")
    end

    paginated_request = (request.query_parameters.keys & %w[filter page per_page sort]).any?
    total_count = records.count if paginated_request
    sort = params[:sort].presence || "name"
    unless %w[name popular].include?(sort) && (sort != "popular" || catalog.in?([ Brand, Category ]))
      render json: { error: "invalid sort parameter" }, status: :bad_request
      return
    end

    if sort == "popular"
      records = records.left_joins(:products).group("#{catalog.table_name}.id")
        .order(Arel.sql("COUNT(products.id) DESC, LOWER(#{catalog.table_name}.name) ASC, #{catalog.table_name}.id ASC"))
    else
      records = records.order(Arel.sql("LOWER(#{catalog.table_name}.name) ASC, #{catalog.table_name}.id ASC"))
    end

    # Keep the no-parameter array response for existing catalog consumers.
    # Admin screens opt into the paginated envelope by sending any list parameter.
    if paginated_request
      page = Integer(params[:page] || 1)
      per_page = Integer(params[:per_page] || 20)
      if page < 1 || per_page < 1 || per_page > 100
        render json: { error: "invalid pagination or filter parameters" }, status: :bad_request
        return
      end

      total_pages = (total_count + per_page - 1) / per_page
      records = records.offset((page - 1) * per_page).limit(per_page)

      if catalog.in?([ Brand, Category ])
        product_counts = catalog.left_joins(:products).where(id: records.map(&:id)).group(:id).count("products.id")
        items = records.map { |record| catalog_payload(record).merge(product_count: product_counts.fetch(record.id, 0)) }
      else
        items = records.map { |record| catalog_payload(record) }
      end

      render json: {
        items: items,
        pagination: {
          page: page,
          per_page: per_page,
          total_count: total_count,
          total_pages: total_pages
        }
      }
      return
    end

    if catalog.in?([ Brand, Category ])
      product_counts = catalog.left_joins(:products).group(:id).count("products.id")
      render json: records.map { |record| catalog_payload(record).merge(product_count: product_counts.fetch(record.id, 0)) }
    else
      render json: records.map { |record| catalog_payload(record) }
    end
  rescue ArgumentError, TypeError
    render json: { error: "invalid pagination or filter parameters" }, status: :bad_request
  end

  def create
    record = catalog.create!(catalog_params)
    render json: catalog_payload(record), status: :created
  rescue ActiveRecord::RecordInvalid => e
    render_catalog_error(e.record)
  rescue ActiveRecord::RecordNotUnique
    render json: { error: "duplicate_name" }, status: :conflict
  end

  def update
    record = catalog.find(params[:id])
    record.update!(catalog_params)
    render json: catalog_payload(record)
  rescue ActiveRecord::RecordInvalid => e
    render_catalog_error(e.record)
  rescue ActiveRecord::RecordNotUnique
    render json: { error: "duplicate_name" }, status: :conflict
  end

  def destroy
    record = catalog.find(params[:id])
    if record.destroy
      head :no_content
    else
      render json: { error: "in_use", details: record.errors.full_messages }, status: :conflict
    end
  rescue ActiveRecord::InvalidForeignKey
    render json: { error: "in_use" }, status: :conflict
  end

  private

  def catalog
    { "brands" => Brand, "categories" => Category, "unit_measures" => UnitMeasure }.fetch(params[:catalog])
  end

  def catalog_params
    permitted = [ :name ]
    if params[:catalog] == "unit_measures"
      permitted += [ :normalization_dimension, :normalization_factor, :normalized_unit ]
    end
    attributes = params.permit(*permitted)
    attributes.require(:name) if action_name == "create" || params[:catalog] != "unit_measures"
    attributes
  end

  def catalog_payload(record)
    fields = [ :id, :name ]
    if record.is_a?(UnitMeasure)
      fields += [ :normalization_dimension, :normalization_factor, :normalized_unit ]
    end
    record.as_json(only: fields)
  end

  def render_catalog_error(record)
    if record.errors.of_kind?(:name, :taken)
      render json: { error: "duplicate_name" }, status: :conflict
    else
      render json: { errors: record.errors.full_messages }, status: :unprocessable_content
    end
  end
end
